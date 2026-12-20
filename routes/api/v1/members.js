// @ts-check
'use strict'

/**
 * /api/v1/members：個案基本資料（以學號 uid 為資源識別）
 * 讀寫範圍維持現狀：所有登入角色都可讀寫；建檔人、修改人一律取登入者。
 */

const express = require('express')
const { Op, QueryTypes } = require('sequelize')
const db = require('../../../models')
const { getPrincipal } = require('../../../lib/auth/middleware')
const { audit, changedFields, changeSummary } = require('../../../lib/audit')

/** 操作紀錄：基本資料欄位名稱 */
const MEMBER_FIELD_LABELS = {
  name: '姓名', cardId: '身分證字號', birthday: '出生年月日', sex: '性別', marry: '婚姻狀況',
  dept: '系所', grade: '年級', class: '班級', mobile: '行動電話', tel: '市內電話', email: 'E-Mail',
  isContact: '聯絡時可表明輔導中心', address: '住宿地址', regaddress: '戶籍地址',
  contactName: '緊急聯絡人', contactRelation: '緊急聯絡人關係', contactTel: '緊急聯絡人電話', contactPhone: '緊急聯絡人手機'
}
const { ApiError, notFound, conflict } = require('../../../lib/errors')
const { ok, created, paginate } = require('../../../lib/respond')
const { z, parse, bool, text, requiredText, pagination } = require('../../../lib/validate')

const router = express.Router()

/** 學號（路徑參數） */
const uidParam = z.string().trim().min(1, '必填').max(50)

/** 日期：空字串、null 視為未填；其餘必須可解析 */
const optionalDate = z.union([z.literal(''), z.null(), z.string().trim()])
  .transform(v => (v === '' || v === null ? null : v))
  .refine(v => v === null || !Number.isNaN(Date.parse(v)), { message: '日期格式錯誤' })

/** 可修改的欄位（不含 uid、建檔人） */
const MemberFields = z.object({
  name: requiredText(50),
  cardId: text(20),
  birthday: optionalDate,
  sex: text(10),
  marry: bool,
  dept: text(100),
  grade: text(20),
  class: text(20),
  mobile: text(30),
  tel: text(30),
  email: text(100),
  isContact: bool,
  address: text(255),
  regaddress: text(255),
  contactName: text(50),
  contactRelation: text(20),
  contactTel: text(30),
  contactPhone: text(30)
})

/** 新增：uid 必填，其餘沿用欄位規則（布林預設 false） */
const MemberCreate = MemberFields.extend({
  uid: uidParam,
  marry: bool.default(false),
  isContact: bool.default(false),
  birthday: optionalDate.optional()
}).partial({
  cardId: true, sex: true, dept: true, grade: true, class: true, mobile: true, tel: true, email: true,
  address: true, regaddress: true, contactName: true, contactRelation: true, contactTel: true, contactPhone: true
})

/** 修改：全部選填、不套預設值 */
const MemberPatch = MemberFields.partial()

const ListQuery = pagination.extend({
  q: z.string().trim().max(50).optional()
})

const INCLUDE_PEOPLE = [
  { association: 'refCreator', attributes: ['username'] },
  { association: 'refEditor', attributes: ['username'] }
]

/**
 * 以台灣時區取得 YYYY-MM-DD
 * @param {Date} d
 * @returns {string}
 */
function toTaipeiDate (d) {
  return d.toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' })
}

/**
 * 依生日計算足歲（以台灣時區的日期比較）
 * @param {Date} birthday
 * @param {Date} [now]
 * @returns {number}
 */
function fullAge (birthday, now = new Date()) {
  const [by, bm, bd] = toTaipeiDate(birthday).split('-').map(Number)
  const [ny, nm, nd] = toTaipeiDate(now).split('-').map(Number)
  return ny - by - (nm < bm || (nm === bm && nd < bd) ? 1 : 0)
}

/**
 * Member 轉成回傳用物件。
 * model 的 birthday getter 在 null 時會變成 1970-01-01、且用 UTC 取日期（+08:00 會少一天），
 * 這裡改用原始值處理：null → null，其餘以台灣時區輸出 YYYY-MM-DD，並重算年齡。
 * @param {import('sequelize').Model & import('../../../models/types').MemberAttrs} member
 */
function serializeMember (member) {
  /** @type {Record<string, unknown>} */
  const json = member.toJSON()
  /** @type {unknown} */
  const raw = member.getDataValue('birthday')
  const birthday = raw === null || raw === undefined ? null : new Date(/** @type {string | Date} */ (raw))
  const valid = birthday !== null && !Number.isNaN(birthday.getTime())
  json.birthday = valid ? toTaipeiDate(birthday) : null
  json.age = valid ? fullAge(birthday) : null
  return json
}

/**
 * 去掉 LIKE 萬用字元，避免使用者輸入影響比對
 * @param {string} s
 * @returns {string}
 */
function stripLikeWildcards (s) {
  return s.replace(/[%_[\]]/g, '')
}

/**
 * 依學號找未刪除的基本資料（含建檔人、修改人）
 * @param {string} uid
 */
async function findByUid (uid) {
  return db.Member.findOne({ include: INCLUDE_PEOPLE, where: { uid } })
}

// 清單／搜尋：q 比對學號（完全相同）或姓名（部分相同）
router.get('/', async (req, res) => {
  const q = parse(ListQuery, req.query)
  const { options, meta } = paginate(q)
  const keyword = q.q === undefined ? '' : stripLikeWildcards(q.q)
  const where = keyword === ''
    ? {}
    : { [Op.or]: [{ uid: keyword }, { name: { [Op.like]: `%${keyword}%` } }] }
  const { rows, count } = await db.Member.findAndCountAll({
    include: INCLUDE_PEOPLE,
    where,
    order: [['updatedAt', 'DESC'], ['id', 'DESC']],
    distinct: true,
    ...options
  })
  ok(res, rows.map(serializeMember), meta(count))
})

router.get('/:uid', async (req, res) => {
  const uid = parse(uidParam, req.params.uid)
  const member = await findByUid(uid)
  if (member === null) throw notFound()
  await audit(req, res, { action: 'view', resource: 'member', resourceId: uid })
  ok(res, serializeMember(member))
})

/**
 * 由校務資料庫取得基本資料（預存程序，參數化查詢）；查無資料回 null
 * @param {string} uid
 * @returns {Promise<Record<string, unknown> | null>}
 */
async function fetchSchoolProfile (uid) {
  /** @type {Record<string, unknown>[]} */
  const rows = await db.sequelize.query('[dbo].[getMemberData] :uid', {
    replacements: { uid },
    type: QueryTypes.SELECT,
    nest: true
  })
  return rows[0] ?? null
}

router.get('/:uid/school-profile', async (req, res) => {
  const uid = parse(uidParam, req.params.uid)
  const profile = await fetchSchoolProfile(uid)
  if (profile === null) throw notFound('查無學生資料')
  ok(res, profile)
})

/**
 * 開啟基本資料時自動同步的欄位：本系統欄位 ← 校務資料欄位
 * （年齡由生日即時計算，不需同步）
 * @type {ReadonlyArray<readonly [keyof import('../../../models/types').MemberAttrs, string, string]>}
 */
const SYNC_FIELDS = [
  ['dept', 'dept_name', '系所'],
  ['grade', 'degree', '年級'],
  ['class', 'class', '班級'],
  ['mobile', 'mobile', '行動電話'],
  ['tel', 'tel', '市內電話'],
  ['email', 'mail', 'E-Mail'],
  ['address', 'addr', '住宿地址'],
  ['regaddress', 'nom_addr', '戶籍地址'],
  ['contactName', 'spvr_name', '緊急聯絡人'],
  ['contactRelation', 'relatn_name', '緊急聯絡人關係'],
  ['contactTel', 'spvr_tel', '緊急聯絡人電話']
]

/**
 * 校務資料的值轉成字串
 * @param {unknown} v
 * @returns {string}
 */
function schoolText (v) {
  if (v === null || v === undefined) return ''
  if (typeof v === 'string') return v.trim()
  if (typeof v === 'number') return String(v)
  return ''
}

// 依教務處最新資料更新系所、年級、班級、聯絡方式、緊急聯絡人
// 只覆蓋教務處有值且不同的欄位；教務處查無或暫時無法連線時不更新（synced: false），不影響開啟
router.post('/:uid/sync-school-profile', async (req, res) => {
  const uid = parse(uidParam, req.params.uid)
  const member = await db.Member.findOne({ where: { uid } })
  if (member === null) throw notFound()

  /** @type {Record<string, unknown> | null} */
  let profile = null
  let synced = false
  try {
    profile = await fetchSchoolProfile(uid)
    synced = profile !== null
  } catch (err) {
    console.error(`[sync-school-profile ${uid}]`, err)
  }

  /** @type {Record<string, string>} */
  const changes = {}
  /** @type {string[]} */
  const changed = []
  if (profile !== null) {
    for (const [field, source, label] of SYNC_FIELDS) {
      const next = schoolText(profile[source])
      const prev = schoolText(member.getDataValue(field))
      if (next !== '' && next !== prev) {
        changes[field] = next
        changed.push(label)
      }
    }
  }
  if (changed.length > 0) await member.update(changes)
  // 開啟基本資料＝查看個人資料；教務處自動更新另記一筆
  await audit(req, res, { action: 'view', resource: 'member', resourceId: uid })
  if (changed.length > 0) await audit(req, res, { action: 'update', resource: 'member', resourceId: uid, summary: `依教務處資料更新：${changed.join('、')}` })

  const fresh = await findByUid(uid)
  if (fresh === null) throw notFound()
  ok(res, { member: serializeMember(fresh), synced, changed })
})

router.post('/', async (req, res) => {
  const p = getPrincipal(res)
  const body = parse(MemberCreate, req.body)
  if (await findByUid(body.uid) !== null) throw conflict('此學號已建立過基本資料')
  // 同時建立時由資料庫唯一索引把關（UniqueConstraintError → 409）
  const member = await db.Member.create({ ...body, creator: p.account, editor: p.account })
  const fresh = await findByUid(member.uid)
  if (fresh === null) throw notFound()
  await audit(req, res, { action: 'create', resource: 'member', resourceId: member.uid })
  created(res, `/api/v1/members/${encodeURIComponent(member.uid)}`, serializeMember(fresh))
})

router.patch('/:uid', async (req, res) => {
  const p = getPrincipal(res)
  const uid = parse(uidParam, req.params.uid)
  const body = parse(MemberPatch, req.body)
  const member = await db.Member.findOne({ where: { uid } })
  if (member === null) throw notFound()
  // 生日以 YYYY-MM-DD 比較（serializeMember 已轉成台灣日期）
  const fields = changedFields(serializeMember(member), body, MEMBER_FIELD_LABELS)
  await member.update({ ...body, editor: p.account })
  const fresh = await findByUid(uid)
  if (fresh === null) throw notFound()
  await audit(req, res, { action: 'update', resource: 'member', resourceId: uid, summary: changeSummary(fields) })
  ok(res, serializeMember(fresh))
})

// 個案基本資料不提供刪除（舊版也未實作；資料敏感且被個案紀錄以學號引用）
router.delete('/:uid', (req, res) => {
  res.set('Allow', 'GET, PATCH')
  throw new ApiError(405, '不允許的操作', { detail: '個案基本資料不提供刪除' })
})

module.exports = Object.assign(router, { serializeMember })
