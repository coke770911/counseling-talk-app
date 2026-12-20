// @ts-check
'use strict'

/**
 * 晤談紀錄 API（掛在 /api/v1 根目錄，路徑自帶前綴）
 * - GET    /talk-records?q=&page=&pageSize=   清單／依學號、姓名搜尋
 * - GET    /talk-records/:id
 * - PATCH  /talk-records/:id                  只有輸入者本人或 ADMIN
 * - DELETE /talk-records/:id                  只有輸入者本人或 ADMIN
 * - GET    /cases/:caseId/talk-records        某個案的紀錄
 * - POST   /cases/:caseId/talk-records        新增（201）
 *
 * 角色範圍（讀取）：ADMIN 全部；CASE_MANAGER 自己管理的個案；COUNSELOR / INTERN 自己輸入的紀錄。
 * 一律排除已刪除個案的紀錄。
 */

const express = require('express')
const { Op } = require('sequelize')
const db = require('../../../models')
const { getPrincipal } = require('../../../lib/auth/middleware')
const { audit, changedFields, changeSummary } = require('../../../lib/audit')
const { ApiError, notFound, forbidden, conflict, unprocessable } = require('../../../lib/errors')
const { ok, created, noContent, paginate } = require('../../../lib/respond')
const { z, parse, id, dateTime, text, themeIds, pagination } = require('../../../lib/validate')

/** @typedef {import('../../../lib/auth/middleware').Actor} Principal */
/** @typedef {import('../../../models/types').TalkRecordAttrs} TalkRecordAttrs */
/** @typedef {import('../../../models/types').CaseRecordAttrs} CaseRecordAttrs */

const router = express.Router()

/** 清單與單筆共用的關聯（Tabulator 欄位依賴這些名稱） */
function listInclude () {
  return [
    {
      association: 'refCase',
      attributes: ['id', 'memberUid', 'memberName', 'memberSex', 'memberDept', 'memberGrade', 'memberClass', 'memberDeptFull', 'caseManage', 'caseAssign', 'isClose'],
      paranoid: false,
      required: true
    },
    { association: 'refkeyinUser', attributes: ['username'] },
    { association: 'refProcess', attributes: ['content'] },
    { association: 'refLevel', attributes: ['content', 'colorValue'] }
  ]
}

/**
 * 依角色產生讀取範圍條件
 * @param {Principal} p
 * @returns {import('sequelize').WhereOptions<TalkRecordAttrs>}
 */
function scopeWhere (p) {
  /** @type {import('sequelize').WhereOptions<TalkRecordAttrs>} */
  const base = { '$refCase.deletedAt$': { [Op.is]: null } }
  if (p.dataScope === 'all') return base
  if (p.dataScope === 'managed') return { ...base, '$refCase.caseManage$': p.account }
  // 範圍為「指派給自己」：只看自己輸入的紀錄
  return { ...base, keyinUser: p.account }
}

/**
 * 在角色範圍內查詢單筆晤談紀錄，查不到回 null
 * @param {number} talkId
 * @param {Principal} p
 */
async function findInScope (talkId, p) {
  return db.TalkRecord.findOne({
    include: listInclude(),
    where: { [Op.and]: [scopeWhere(p), { id: talkId }] }
  })
}

/**
 * 是否可以為此個案新增晤談紀錄：資料範圍為全部、該個案的個管員或指派的心理師
 * @param {Pick<CaseRecordAttrs, 'caseManage' | 'caseAssign'>} caseRecord
 * @param {Principal} p
 * @returns {boolean}
 */
function canWriteCase (caseRecord, p) {
  return p.dataScope === 'all' || caseRecord.caseManage === p.account || caseRecord.caseAssign === p.account
}

/**
 * 是否可以修改／刪除此紀錄：輸入者本人（個案未結案），或具備 talk.manageAll 權限
 * @param {{ keyinUser: string }} record
 * @param {{ isClose: boolean }} caseRecord
 * @param {Principal} p
 * @returns {boolean}
 */
function canModifyRecord (record, caseRecord, p) {
  if (p.permissions.has('talk.manageAll')) return true
  return record.keyinUser === p.account && !caseRecord.isClose
}

/** 主題：未勾選時轉成空陣列，讓錯誤訊息是「至少選擇一個主題」 */
const themesField = z.preprocess(v => v ?? [], themeIds)

/** 操作紀錄：晤談紀錄欄位名稱 */
const TALK_FIELD_LABELS = {
  keyinDate: '晤談日期', refProcessesId: '處理方式', refLevelId: '危機評估',
  themes: '會談主題', talkContent: '晤談內容', processPlan: '評估處遇及未來計畫'
}

const TalkCreate = z.object({
  keyinDate: dateTime,
  refProcessesId: id,
  refLevelId: id,
  themes: themesField,
  talkContent: text(3000).default(''),
  processPlan: text(3000).default(''),
  /** 從行事曆事件填寫時帶入，用來標記該事件已填紀錄 */
  calendarId: id.optional()
})

const TalkPatch = z.object({
  keyinDate: dateTime,
  refProcessesId: id,
  refLevelId: id,
  themes: themesField,
  talkContent: text(3000),
  processPlan: text(3000)
}).partial()

/**
 * 確認處理方式、危機評估代碼存在
 * @param {{ refProcessesId?: number, refLevelId?: number }} body
 */
async function assertRefsExist (body) {
  const [proc, level] = await Promise.all([
    body.refProcessesId === undefined ? true : db.RefProcess.findByPk(body.refProcessesId),
    body.refLevelId === undefined ? true : db.RefLevel.findByPk(body.refLevelId)
  ])
  /** @type {Record<string, string>} */
  const errors = {}
  if (proc === null) errors.refProcessesId = '處理方式不存在'
  if (level === null) errors.refLevelId = '危機評估不存在'
  if (Object.keys(errors).length > 0) throw new ApiError(422, '資料驗證失敗', { errors })
}

/**
 * 同一人、同一個案、同一時間不可重複（資料庫另有唯一索引把關）
 * @param {number} caseId
 * @param {string} keyinUser
 * @param {Date} keyinDate
 * @param {number} [exceptId]
 * @param {import('sequelize').Transaction} [transaction]
 */
async function assertNotDuplicate (caseId, keyinUser, keyinDate, exceptId, transaction) {
  const dup = await db.TalkRecord.findOne({ where: { caseId, keyinUser, keyinDate }, transaction })
  if (dup !== null && dup.id !== exceptId) throw conflict('已有相同時間的晤談紀錄')
}

/** 燈號（危機評估）篩選：逗號分隔的 RefLevel id，例如 levelIds=2,3 */
const levelIdsQuery = z.string().trim().regex(/^\d+(,\d+)*$/, '燈號格式錯誤')
  .transform(v => [...new Set(v.split(',').map(Number))])
  .optional()

// 清單（可用 q 搜尋學號或姓名、levelIds 篩選燈號）
router.get('/talk-records', async (req, res) => {
  const q = parse(pagination.extend({ q: z.string().trim().max(50).optional(), levelIds: levelIdsQuery }), req.query)
  const p = getPrincipal(res)
  /** @type {import('sequelize').WhereOptions<TalkRecordAttrs>[]} */
  const conditions = [scopeWhere(p)]
  if (q.levelIds !== undefined && q.levelIds.length > 0) conditions.push({ refLevelId: { [Op.in]: q.levelIds } })
  if (q.q !== undefined && q.q !== '') {
    conditions.push({
      [Op.or]: [
        { '$refCase.memberUid$': q.q },
        { '$refCase.memberName$': { [Op.like]: `%${q.q}%` } }
      ]
    })
  }
  const pg = paginate(q)
  const { rows, count } = await db.TalkRecord.findAndCountAll({
    include: listInclude(),
    where: { [Op.and]: conditions },
    order: [['updatedAt', 'DESC']],
    distinct: true,
    ...pg.options
  })
  ok(res, rows, pg.meta(count))
})

// 單筆
router.get('/talk-records/:id', async (req, res) => {
  const talkId = parse(id, req.params.id)
  const record = await findInScope(talkId, getPrincipal(res))
  if (record === null) throw notFound()
  await audit(req, res, { action: 'view', resource: 'talk', resourceId: talkId, summary: `個案 ${record.caseId}` })
  ok(res, record)
})

// 某個案的紀錄
router.get('/cases/:caseId/talk-records', async (req, res) => {
  const caseId = parse(id, req.params.caseId)
  const p = getPrincipal(res)
  const caseRecord = await db.CaseRecord.findByPk(caseId)
  if (caseRecord === null) throw notFound('個案不存在')
  const rows = await db.TalkRecord.findAll({
    include: listInclude(),
    where: { [Op.and]: [scopeWhere(p), { caseId }] },
    order: [['keyinDate', 'ASC']]
  })
  ok(res, rows, { total: rows.length })
})

// 新增
router.post('/cases/:caseId/talk-records', async (req, res) => {
  const caseId = parse(id, req.params.caseId)
  const p = getPrincipal(res)
  const body = parse(TalkCreate, req.body)
  const keyinDate = new Date(body.keyinDate)

  const caseRecord = await db.CaseRecord.findByPk(caseId)
  if (caseRecord === null) throw notFound('個案不存在')
  if (!canWriteCase(caseRecord, p)) throw forbidden()
  if (caseRecord.isClose) throw conflict('個案已結案，無法再填寫晤談紀錄')
  await assertRefsExist(body)

  const record = await db.sequelize.transaction(async (transaction) => {
    await assertNotDuplicate(caseId, p.account, keyinDate, undefined, transaction)
    const newRecord = await db.TalkRecord.create({
      caseId,
      keyinUser: p.account,
      keyinDate,
      refProcessesId: body.refProcessesId,
      refLevelId: body.refLevelId,
      refTheme: body.themes,
      talkContent: body.talkContent,
      processPlan: body.processPlan
    }, { transaction })
    if (body.calendarId !== undefined) {
      // 只連結同一個案、尚未連結的事件；不符合時忽略（不影響紀錄建立）
      await db.Calendar.update({ talkId: newRecord.id }, {
        where: { id: body.calendarId, caserecordId: caseId, [Op.or]: [{ talkId: 0 }, { talkId: null }] },
        transaction
      })
    }
    return newRecord
  })
  await audit(req, res, { action: 'create', resource: 'talk', resourceId: record.id, summary: `個案 ${caseId}` })
  created(res, `/api/v1/talk-records/${record.id}`, record)
})

/**
 * 取得可修改的紀錄（不在讀取範圍 404；沒有修改權 403）
 * @param {number} talkId
 * @param {Principal} p
 */
async function loadModifiable (talkId, p) {
  const record = await findInScope(talkId, p)
  if (record === null) throw notFound()
  const caseRecord = await db.CaseRecord.findByPk(record.caseId, { paranoid: false })
  if (caseRecord === null) throw notFound('個案不存在')
  if (!canModifyRecord(record, caseRecord, p)) {
    if (record.keyinUser === p.account && caseRecord.isClose) throw conflict('個案已結案，無法修改晤談紀錄')
    throw forbidden('只有輸入者本人可以修改')
  }
  return record
}

// 修改（只改有給的欄位）
router.patch('/talk-records/:id', async (req, res) => {
  const talkId = parse(id, req.params.id)
  const p = getPrincipal(res)
  const body = parse(TalkPatch, req.body)
  if (Object.keys(body).length === 0) throw unprocessable('沒有要修改的欄位')
  const record = await loadModifiable(talkId, p)
  await assertRefsExist(body)

  /** @type {Partial<TalkRecordAttrs>} */
  const changes = {}
  if (body.keyinDate !== undefined) changes.keyinDate = new Date(body.keyinDate)
  if (body.refProcessesId !== undefined) changes.refProcessesId = body.refProcessesId
  if (body.refLevelId !== undefined) changes.refLevelId = body.refLevelId
  if (body.themes !== undefined) changes.refTheme = body.themes
  if (body.talkContent !== undefined) changes.talkContent = body.talkContent
  if (body.processPlan !== undefined) changes.processPlan = body.processPlan

  // 修改前先比對有變動的欄位（只記欄位名稱）
  const fields = changedFields({ ...record.get({ plain: true }), themes: record.refTheme }, body, TALK_FIELD_LABELS)
  await db.sequelize.transaction(async (transaction) => {
    if (changes.keyinDate !== undefined) {
      await assertNotDuplicate(record.caseId, record.keyinUser, changes.keyinDate, record.id, transaction)
    }
    await record.update(changes, { transaction })
  })
  const fresh = await findInScope(talkId, p)
  await audit(req, res, { action: 'update', resource: 'talk', resourceId: talkId, summary: `個案 ${record.caseId}；${changeSummary(fields)}` })
  ok(res, fresh)
})

// 刪除（軟刪除）
router.delete('/talk-records/:id', async (req, res) => {
  const talkId = parse(id, req.params.id)
  const record = await loadModifiable(talkId, getPrincipal(res))
  await record.destroy()
  await audit(req, res, { action: 'delete', resource: 'talk', resourceId: talkId, summary: `個案 ${record.caseId}` })
  noContent(res)
})

module.exports = Object.assign(router, { scopeWhere, findInScope, canWriteCase, canModifyRecord })
