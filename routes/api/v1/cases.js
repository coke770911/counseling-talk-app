// @ts-check
'use strict'

/**
 * /api/v1/cases：個案追蹤，以及 /api/v1/cases/:id/closure 結案紀錄
 *
 * 角色範圍（讀取與寫入一致，範圍外的個案一律回 404）：
 * - ADMIN：全部
 * - CASE_MANAGER：caseManage = 自己
 * - COUNSELOR / INTERN：caseAssign = 自己且未結案；晤談紀錄只列自己輸入的
 */

const express = require('express')
const { Op } = require('sequelize')
const db = require('../../../models')
const { requirePermission, getPrincipal } = require('../../../lib/auth/middleware')
const { audit, changedFields, changeSummary } = require('../../../lib/audit')

/** 操作紀錄：個案欄位名稱 */
const CASE_FIELD_LABELS = {
  memberIdentity: '個案身份', memberSource: '個案來源', caseManage: '個管員', caseAssign: '心理師'
}
/** 操作紀錄：結案紀錄欄位名稱 */
const CLOSURE_FIELD_LABELS = {
  closeReason: '結案原因', themes: '會談主題', evaluationAnalysis: '問題評估、分析',
  targetAchievement: '目標達成情形', processed: '處理情形', futureAdvice: '未來建議'
}
const { notFound, conflict, unprocessable, ApiError } = require('../../../lib/errors')
const { ok, created, noContent } = require('../../../lib/respond')
const { z, parse, id, text, requiredText, themeIds } = require('../../../lib/validate')

const { notify } = require('../../../lib/notify')

const router = express.Router()

/** @typedef {import('../../../lib/auth/middleware').Actor} Principal */
/** @typedef {import('../../../models/types').CaseRecordAttrs} CaseRecordAttrs */

/** 清單回傳的個案欄位（與前端 Tabulator 對應） */
const CASE_ATTRIBUTES = [
  'id', 'memberUid', 'memberName', 'memberSex', 'memberDept', 'memberGrade', 'memberClass', 'memberDeptFull',
  'memberIdentity', 'memberSource', 'caseManage', 'caseAssign', 'isClose', 'createdAt', 'updatedAt', 'deletedAt',
  'isCloseName', 'createdLocal'
]

/**
 * 依角色的資料範圍限制可見的個案
 * @param {Principal} p
 * @returns {import('sequelize').WhereOptions<CaseRecordAttrs>}
 */
function scopeWhere (p) {
  if (p.dataScope === 'all') return {}
  if (p.dataScope === 'managed') return { caseManage: p.account }
  return { caseAssign: p.account, isClose: false }
}

/**
 * 取得範圍內的單一個案，找不到（或無權限）丟 404
 * @param {Principal} p
 * @param {number} caseId
 * @param {import('sequelize').Transaction} [transaction]
 */
async function findCaseInScope (p, caseId, transaction) {
  const found = await db.CaseRecord.findOne({ where: { ...scopeWhere(p), id: caseId }, transaction })
  if (found === null) throw notFound('找不到個案，或沒有權限存取')
  return found
}

/**
 * 檢查帳號是否為啟用中的人員（空值視為不指定）
 * @param {string | null | undefined} account
 * @param {string} field
 */
async function assertStaff (account, field) {
  if (account === undefined || account === null) return
  const user = await db.UserData.findOne({ attributes: ['id'], where: { account, isDisabled: false } })
  if (user === null) throw new ApiError(422, '資料驗證失敗', { errors: { [field]: '人員不存在或已停用' } })
}

/** 空字串視為 null（例如「不指定心理師」） */
const optionalAccount = z.union([z.string().trim().max(50), z.null()])
  .transform(v => (v === null || v === '' ? null : v))

const ListQuery = z.object({
  q: z.string().trim().max(50).optional(),
  status: z.enum(['open', 'closed', 'all']).default('all')
})

const CaseCreate = z.object({
  memberUid: requiredText(20),
  memberIdentity: id,
  memberSource: id,
  caseManage: optionalAccount.optional(),
  caseAssign: optionalAccount.optional()
})

const CasePatch = z.object({
  memberIdentity: id,
  memberSource: id,
  caseManage: optionalAccount,
  caseAssign: optionalAccount
}).partial()

const ClosureBody = z.object({
  closeReason: id,
  themes: themeIds,
  evaluationAnalysis: text(3000).default(''),
  targetAchievement: text(3000).default(''),
  processed: text(3000).default(''),
  futureAdvice: text(3000).default('')
})

const ClosurePatch = z.object({
  closeReason: id,
  themes: themeIds,
  evaluationAnalysis: text(3000),
  targetAchievement: text(3000),
  processed: text(3000),
  futureAdvice: text(3000)
}).partial()

/**
 * 結案紀錄轉成回應格式（主題轉成數字陣列）
 * @param {import('sequelize').Model} closure
 */
function closureJson (closure) {
  /** @type {import('../../../models/types').CloseRecordAttrs & { refkeyinUser?: { username: string } }} */
  const plain = closure.get({ plain: true })
  const themes = (plain.refTheme ?? '').split(',').filter(s => s !== '').map(Number)
  return { ...plain, themes }
}

/* ---------------- 個案 ---------------- */

// 清單 / 搜尋（學號完全相符或姓名部分相符）
router.get('/', async (req, res) => {
  const q = parse(ListQuery, req.query)
  const p = getPrincipal(res)

  /** @type {import('sequelize').WhereOptions<CaseRecordAttrs>[]} */
  const conditions = [scopeWhere(p)]
  if (q.status === 'open') conditions.push({ isClose: false })
  if (q.status === 'closed') conditions.push({ isClose: true })
  if (q.q !== undefined && q.q !== '') {
    conditions.push({
      [Op.or]: [
        { memberUid: q.q },
        { memberName: { [Op.like]: `%${q.q}%` } }
      ]
    })
  }

  const rows = await db.CaseRecord.findAll({
    attributes: CASE_ATTRIBUTES,
    include: [
      { association: 'refcaseCreator', attributes: ['username'] },
      { association: 'refcaseManage', attributes: ['username'] },
      { association: 'refcaseAssign', attributes: ['username'] },
      { association: 'refIdentity', attributes: ['content'] },
      { association: 'refSource', attributes: ['content'] },
      {
        association: 'hasTalkRecord',
        required: false,
        where: p.dataScope === 'assigned' ? { keyinUser: p.account } : undefined,
        include: [
          { association: 'refkeyinUser', attributes: ['username'] },
          { association: 'refProcess', attributes: ['content'] },
          { association: 'refLevel', attributes: ['content', 'colorValue'] }
        ]
      }
    ],
    where: { [Op.and]: conditions },
    order: [['updatedAt', 'DESC'], ['isClose', 'DESC']]
  })
  ok(res, rows, { total: rows.length })
})

// 單筆
router.get('/:id', async (req, res) => {
  const caseId = parse(id, req.params.id)
  const p = getPrincipal(res)
  const row = await db.CaseRecord.findOne({
    include: [
      { association: 'refcaseCreator', attributes: ['username'] },
      { association: 'refcaseManage', attributes: ['username'] },
      { association: 'refcaseAssign', attributes: ['username'] },
      { association: 'refIdentity', attributes: ['content'] },
      { association: 'refSource', attributes: ['content'] }
    ],
    where: { ...scopeWhere(p), id: caseId }
  })
  if (row === null) throw notFound('找不到個案，或沒有權限存取')
  ok(res, row)
})

// 建立個案（同一學生、同一來源只能有一筆未結案）
router.post('/', requirePermission('case.create'), async (req, res) => {
  const body = parse(CaseCreate, req.body)
  const p = getPrincipal(res)
  await Promise.all([assertStaff(body.caseManage, 'caseManage'), assertStaff(body.caseAssign, 'caseAssign')])

  const row = await db.sequelize.transaction(async (transaction) => {
    const member = await db.Member.findOne({ where: { uid: body.memberUid }, transaction })
    if (member === null) {
      throw new ApiError(422, '資料驗證失敗', { errors: { memberUid: '尚未建立個案基本資料' } })
    }
    const [caseRow, isNew] = await db.CaseRecord.findOrCreate({
      where: { memberUid: member.uid, memberSource: body.memberSource, isClose: false },
      defaults: {
        memberUid: member.uid,
        memberName: member.name,
        memberSex: member.sex,
        memberDept: member.dept,
        memberGrade: member.grade,
        memberClass: member.class,
        memberIdentity: body.memberIdentity,
        memberSource: body.memberSource,
        caseCreator: p.account,
        caseManage: body.caseManage ?? null,
        caseAssign: body.caseAssign ?? null,
        isClose: false
      },
      transaction
    })
    if (!isNew) throw conflict('此學生在相同來源已有未結案的個案')
    notify({
      accounts: [caseRow.caseAssign],
      type: 'case.assigned',
      title: `你被指派新個案：${caseRow.memberName ?? ''}`,
      body: '請至個案追蹤查看',
      link: `/cases?open=${caseRow.id}`,
      actorAccount: p.account,
      transaction
    })
    return caseRow
  })
  await audit(req, res, { action: 'create', resource: 'case', resourceId: row.id, summary: `學號 ${row.memberUid}` })
  created(res, `/api/v1/cases/${row.id}`, row)
})

// 修改派案資料（總個管員、個管員）
router.patch('/:id', requirePermission('case.edit'), async (req, res) => {
  const caseId = parse(id, req.params.id)
  const body = parse(CasePatch, req.body)
  const p = getPrincipal(res)
  await Promise.all([assertStaff(body.caseManage, 'caseManage'), assertStaff(body.caseAssign, 'caseAssign')])

  /** @type {string[]} */
  let fields = []
  const row = await db.sequelize.transaction(async (transaction) => {
    const caseRow = await findCaseInScope(p, caseId, transaction)
    fields = changedFields(caseRow.get({ plain: true }), body, CASE_FIELD_LABELS)
    const newSource = body.memberSource ?? caseRow.memberSource
    if (!caseRow.isClose && newSource !== caseRow.memberSource) {
      const dup = await db.CaseRecord.findOne({
        where: { memberUid: caseRow.memberUid, memberSource: newSource, isClose: false, id: { [Op.ne]: caseId } },
        transaction
      })
      if (dup !== null) throw conflict('此學生在相同來源已有未結案的個案')
    }
    const prevAssign = caseRow.caseAssign
    await caseRow.update(body, { transaction })
    if (caseRow.caseAssign !== prevAssign && caseRow.caseAssign !== null && !caseRow.isClose) {
      notify({
        accounts: [caseRow.caseAssign],
        type: 'case.assigned',
        title: `你被指派個案：${caseRow.memberName ?? ''}`,
        body: '請至個案追蹤查看',
        link: `/cases?open=${caseRow.id}`,
        actorAccount: p.account,
        transaction
      })
    }
    return caseRow
  })
  await audit(req, res, { action: 'update', resource: 'case', resourceId: caseId, summary: changeSummary(fields) })
  ok(res, row)
})

// 刪除個案（僅總個管員）
router.delete('/:id', requirePermission('case.delete'), async (req, res) => {
  const caseId = parse(id, req.params.id)
  const deleted = await db.CaseRecord.destroy({ where: { id: caseId } })
  if (deleted === 0) throw notFound('找不到個案')
  await audit(req, res, { action: 'delete', resource: 'case', resourceId: caseId })
  noContent(res)
})

/* ---------------- 結案紀錄 ---------------- */

router.get('/:id/closure', async (req, res) => {
  const caseId = parse(id, req.params.id)
  const p = getPrincipal(res)
  await findCaseInScope(p, caseId)
  const closure = await db.CloseRecord.findOne({
    include: [{ association: 'refkeyinUser', attributes: ['username'] }],
    where: { caseId }
  })
  if (closure === null) throw notFound('尚無結案紀錄')
  await audit(req, res, { action: 'view', resource: 'closure', resourceId: caseId })
  ok(res, closureJson(closure))
})

// 建立結案紀錄並把個案改為已結案（同一個交易）
router.post('/:id/closure', requirePermission('case.close'), async (req, res) => {
  const caseId = parse(id, req.params.id)
  const body = parse(ClosureBody, req.body)
  const p = getPrincipal(res)

  const closure = await db.sequelize.transaction(async (transaction) => {
    const caseRow = await findCaseInScope(p, caseId, transaction)
    if (caseRow.isClose) throw conflict('個案已結案')
    const [talkCount, existing] = await Promise.all([
      db.TalkRecord.count({ where: { caseId }, transaction }),
      db.CloseRecord.findOne({ where: { caseId }, transaction })
    ])
    if (talkCount === 0) throw unprocessable('尚未有晤談紀錄，無法結案')
    if (existing !== null) throw conflict('已建立過結案紀錄')

    const row = await db.CloseRecord.create({
      caseId,
      closeReason: body.closeReason,
      keyinUser: p.account,
      refTheme: body.themes,
      evaluationAnalysis: body.evaluationAnalysis,
      targetAchievement: body.targetAchievement,
      processed: body.processed,
      futureAdvice: body.futureAdvice
    }, { transaction })
    await caseRow.update({ isClose: true }, { transaction })
    notify({
      accounts: [caseRow.caseManage],
      type: 'case.closed',
      title: `個案已結案：${caseRow.memberName ?? ''}`,
      body: '結案紀錄已建立',
      link: `/cases/${caseId}/closure`,
      actorAccount: p.account,
      transaction
    })
    // 心理師看不到已結案個案，通知不附連結
    if (caseRow.caseAssign !== caseRow.caseManage) {
      notify({
        accounts: [caseRow.caseAssign],
        type: 'case.closed',
        title: `個案已結案：${caseRow.memberName ?? ''}`,
        body: '此個案已完成結案',
        actorAccount: p.account,
        transaction
      })
    }
    return row
  })
  await audit(req, res, { action: 'create', resource: 'closure', resourceId: caseId, summary: '建立結案紀錄並結案' })
  created(res, `/api/v1/cases/${caseId}/closure`, closureJson(closure))
})

// 修改結案紀錄
router.patch('/:id/closure', requirePermission('case.close'), async (req, res) => {
  const caseId = parse(id, req.params.id)
  const body = parse(ClosurePatch, req.body)
  const p = getPrincipal(res)
  await findCaseInScope(p, caseId)
  const closure = await db.CloseRecord.findOne({ where: { caseId } })
  if (closure === null) throw notFound('尚無結案紀錄')
  const { themes, ...rest } = body
  const fields = changedFields({ ...closure.get({ plain: true }), themes: closure.refTheme }, body, CLOSURE_FIELD_LABELS)
  await closure.update(themes === undefined ? rest : { ...rest, refTheme: themes })
  await audit(req, res, { action: 'update', resource: 'closure', resourceId: caseId, summary: changeSummary(fields) })
  ok(res, closureJson(closure))
})

// 頁面路由（routes/case.js、routes/close.js）共用相同的角色範圍
module.exports = Object.assign(router, { scopeWhere, findCaseInScope })
