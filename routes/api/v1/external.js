// @ts-check
'use strict'

/**
 * /api/v1/external：給其他系統（伺服器端）呼叫的 API，說明文件為 docs/intake-api.md
 * - 以 Authorization: Bearer <INTAKE_API_KEY> 驗證，不使用登入 cookie；未設定金鑰時不開放（503）
 * - 可用 INTAKE_ALLOWED_IPS 限制來源主機
 * - 回應不透露學生是否已是個案
 */

const crypto = require('node:crypto')
const express = require('express')
const { Op, UniqueConstraintError } = require('sequelize')
const db = require('../../../models')
const { parsePermissions } = require('../../../lib/access')
const { audit } = require('../../../lib/audit')
const { ApiError, conflict, forbidden, notFound, serviceUnavailable } = require('../../../lib/errors')
const { notify, formatTw } = require('../../../lib/notify')
const { rateLimit } = require('../../../lib/rateLimit')
const { SYSTEM_USER_ID } = require('../../../lib/roles')
const { z, parse } = require('../../../lib/validate')

/** @typedef {import('../../../models/types').IntakeRequestAttrs} IntakeRequestAttrs */

const router = express.Router()

/** 操作紀錄中代表外部系統的帳號 */
const EXTERNAL_ACCOUNT = '外部預約系統'
const MIN_KEY_LENGTH = 32

/** 預約項目：API 代碼 → 顯示名稱（與預約表一致） */
const SERVICES = /** @type {const} */ ({
  counseling: '心理師個別晤談',
  test: '心理測驗',
  psychiatrist: '精神科醫師個別晤談'
})

/**
 * 比對金鑰（先雜湊成固定長度，再以固定時間比較）
 * @param {string} given
 * @param {string} expected
 * @returns {boolean}
 */
function sameKey (given, expected) {
  /** @param {string} s */
  const hash = (s) => crypto.createHash('sha256').update(s).digest()
  return crypto.timingSafeEqual(hash(given), hash(expected))
}

/**
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {void}
 */
function requireApiKey (req, res, next) {
  const expected = (process.env.INTAKE_API_KEY ?? '').trim()
  if (expected.length < MIN_KEY_LENGTH) throw serviceUnavailable('此 API 尚未開放')
  const m = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') ?? '')
  if (m === null || !sameKey(m[1], expected)) {
    res.set('WWW-Authenticate', 'Bearer')
    throw new ApiError(401, '金鑰錯誤', { detail: '請確認 Authorization 標頭' })
  }
  const allowed = (process.env.INTAKE_ALLOWED_IPS ?? '').split(',').map(s => s.trim()).filter(s => s !== '')
  const ip = (req.ip ?? '').replace(/^::ffff:/, '')
  if (allowed.length > 0 && !allowed.includes(ip)) throw forbidden('來源主機未在允許清單內')
  next()
}

/**
 * 解析時間：必須含日期與時分；沒有時區時視為台灣時間。格式或日期不正確回 null
 * @param {string} v
 * @returns {Date | null}
 */
function parseTime (v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/.exec(v)
  if (m === null) return null
  const [, y, mo, d, h, mi, , zone] = m
  // 擋下 2 月 31 日這類不存在的日期
  const probe = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)))
  if (probe.getUTCMonth() !== Number(mo) - 1 || probe.getUTCDate() !== Number(d)) return null
  const at = new Date(`${y}-${mo}-${d}T${h}:${mi}:00${zone ?? '+08:00'}`)
  return Number.isNaN(at.getTime()) ? null : at
}

const timeField = z.string({ error: '必填' }).trim().transform((v, ctx) => {
  const at = parseTime(v)
  if (at === null) {
    ctx.addIssue({ code: 'custom', message: '時間格式錯誤，請用 YYYY-MM-DD HH:mm' })
    return z.NEVER
  }
  return at.toISOString()
})

/** @param {number} max */
const required = (max) => z.string({ error: '必填' }).trim().min(1, '必填').max(max, `最多 ${max} 字`)

/** 勾選項目：直接收表單上的文字，對方調整選項時不需同步修改本系統；重複的只留一個 */
const checkedItems = z.array(required(50), { error: '必須是文字陣列' }).max(50, '最多 50 項')
  .transform(v => [...new Set(v)])
  .refine(v => JSON.stringify(v).length <= 4000, { message: '內容過長' }).default([])

const IntakeBody = z.object({
  requestId: required(50),
  account: required(20).regex(/^[0-9A-Za-z._-]+$/, '只能是英文、數字與 . _ -'),
  name: required(50),
  unit: z.string({ error: '必須是文字' }).trim().max(100, '最多 100 字').default(''),
  mobile: required(30).regex(/^[0-9+()#\- ]+$/, '電話格式錯誤'),
  services: z.array(z.enum(['counseling', 'test', 'psychiatrist'], { error: '只能是 counseling、test、psychiatrist' }), { error: '必填，必須是陣列' })
    .min(1, '至少選擇一個預約項目').transform(v => [...new Set(v)]),
  topics: checkedItems,
  tests: checkedItems,
  preferredTimes: z.array(
    z.object({ start: timeField, end: timeField }, { error: '必須包含 start 與 end' })
      .refine(v => v.end > v.start, { path: ['end'], message: '結束時間必須晚於開始時間' }),
    { error: '必填，必須是陣列' }
  ).min(1, '至少填寫一個預約時間').max(3, '最多三個預約時間')
})

/** 具備 intake.manage 權限的帳號 */
async function managerAccounts () {
  const roles = await db.UserAuth.findAll({ attributes: ['id', 'permissions'] })
  const roleIds = roles.filter(r => parsePermissions(r.permissions).has('intake.manage')).map(r => r.id)
  const users = await db.UserData.findAll({
    attributes: ['account'],
    where: { userauthId: { [Op.in]: roleIds }, isDisabled: false, id: { [Op.ne]: SYSTEM_USER_ID } }
  })
  return users.map(u => u.account)
}

/**
 * 回給對方系統的內容
 * @param {IntakeRequestAttrs} row
 */
function receipt (row) {
  return { id: row.id, requestId: row.requestId, receivedAt: row.createdAt }
}

/**
 * 相同 requestId 已存在時的處理：同一人視為重送；不同人表示編號重複使用
 * @param {IntakeRequestAttrs} existing
 * @param {string} account
 */
function sameRequest (existing, account) {
  if (existing.memberUid.toLowerCase() !== account.toLowerCase()) throw conflict('requestId 已被另一筆預約使用')
  return receipt(existing)
}

router.use(rateLimit({ name: 'external', windowMs: 60_000, max: 120 }))
router.use(requireApiKey)

// 收件：新預約 201；相同 requestId 重送 200，不重複建立也不重複通知
router.post('/intake-requests', async (req, res) => {
  const body = parse(IntakeBody, req.body)
  const existing = await db.IntakeRequest.findOne({ where: { requestId: body.requestId } })
  if (existing !== null) { res.status(200).json({ data: sameRequest(existing, body.account) }); return }

  /** @type {IntakeRequestAttrs} */
  let row
  try {
    row = await db.IntakeRequest.create({
      requestId: body.requestId,
      memberUid: body.account,
      memberName: body.name,
      unitName: body.unit === '' ? null : body.unit,
      mobile: body.mobile,
      services: body.services.map(k => SERVICES[k]),
      topics: body.topics,
      tests: body.tests,
      preferredTimes: body.preferredTimes,
      status: 'pending'
    })
  } catch (err) {
    // 同時送達兩次：由唯一索引擋下，回傳先建立的那筆
    if (!(err instanceof UniqueConstraintError)) throw err
    const winner = await db.IntakeRequest.findOne({ where: { requestId: body.requestId } })
    if (winner === null) throw err
    res.status(200).json({ data: sameRequest(winner, body.account) })
    return
  }
  await audit(req, res, {
    action: 'create', resource: 'intake', resourceId: row.id, actor: null, account: EXTERNAL_ACCOUNT, summary: `學號 ${row.memberUid}`
  })
  try {
    notify({
      accounts: await managerAccounts(),
      type: 'intake.requested',
      title: `學生預約：${row.memberName}`,
      body: `${row.services.join('、')}；希望時間 ${formatTw(new Date(row.preferredTimes[0].start))}`,
      link: `/calendar?intake=${row.id}`,
      dedupeKey: `intake:${row.id}`
    })
  } catch (err) {
    // 預約已收下；通知失敗不讓對方重送
    console.error('[intake] 通知管理者失敗', err)
  }
  res.status(201).json({ data: receipt(row) })
})

router.use((req, res) => { throw notFound('沒有這個 API') })

module.exports = router
