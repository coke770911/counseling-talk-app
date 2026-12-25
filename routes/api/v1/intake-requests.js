// @ts-check
'use strict'

/**
 * /api/v1/intake-requests：學生預約的清單與安排（需要 intake.manage 權限）
 * - GET   /                 清單（預設只列待安排）
 * - GET   /:id              單筆，含學生資料與未結案個案，供安排時自動帶入
 * - POST  /:id/schedule     安排初談：建立基本資料與個案（沒有才建）、指派心理師、排入行事曆
 * - POST  /:id/cancel       取消預約
 */

const express = require('express')
const db = require('../../../models')
const { requirePermission, getPrincipal } = require('../../../lib/auth/middleware')
const { audit } = require('../../../lib/audit')
const { ApiError, notFound, conflict, unprocessable, serviceUnavailable } = require('../../../lib/errors')
const { notify, formatTw, dateTw } = require('../../../lib/notify')
const { ok, noContent } = require('../../../lib/respond')
const { fetchSchoolProfile, toMemberFields } = require('../../../lib/schoolProfile')
const { z, parse, id, dateTime, text, requiredText } = require('../../../lib/validate')

/** @typedef {import('../../../models/types').IntakeRequestAttrs} IntakeRequestAttrs */
/** @typedef {ReturnType<typeof toMemberFields>} MemberFields */

const router = express.Router()
router.use(requirePermission('intake.manage'))

const ListQuery = z.object({ status: z.enum(['pending', 'scheduled', 'cancelled', 'all']).default('pending') })

const ScheduleBody = z.object({
  title: requiredText(200),
  content: text(255).default(''),
  start: dateTime.transform(v => new Date(v)),
  end: dateTime.transform(v => new Date(v)),
  caseAssign: requiredText(50),
  roomId: id.nullable().default(null),
  // 以下只在需要建立新個案時使用
  memberIdentity: id.optional(),
  memberSource: id.optional(),
  caseManage: requiredText(50).optional()
}).refine(v => v.end > v.start, { path: ['end'], message: '結束時間必須晚於開始時間' })

/**
 * @param {number} requestId
 * @returns {Promise<IntakeRequestAttrs>}
 */
async function findRequest (requestId) {
  const row = await db.IntakeRequest.findByPk(requestId)
  if (row === null) throw notFound('找不到這筆預約')
  return row
}

/**
 * 學生最近的未結案個案；已有個案時沿用，不另外開案
 * @param {string} uid
 * @param {import('sequelize').Transaction} [transaction]
 */
async function findOpenCase (uid, transaction) {
  return db.CaseRecord.findOne({
    include: [
      { association: 'refcaseManage', attributes: ['username'] },
      { association: 'refcaseAssign', attributes: ['username'] },
      { association: 'refSource', attributes: ['content'] }
    ],
    where: { memberUid: uid, isClose: false },
    order: [['updatedAt', 'DESC'], ['id', 'DESC']],
    transaction
  })
}

/**
 * 查教務處資料；查無此人（例如教職員）回 null，無法連線時丟錯
 * @param {string} uid
 * @returns {Promise<MemberFields | null>}
 */
async function schoolFields (uid) {
  const profile = await fetchSchoolProfile(uid)
  if (profile === null) return null
  const fields = toMemberFields(profile)
  return fields.name === '' ? null : fields
}

/**
 * 建立基本資料用的欄位：以教務處為準、手機用學生這次填的；教務處查無此人時用預約表的資料
 * @param {IntakeRequestAttrs} row
 * @param {MemberFields | null} school
 */
function newMemberFields (row, school) {
  if (school === null) return { name: row.memberName, dept: row.unitName ?? '', grade: '', class: '', mobile: row.mobile }
  return { ...school, mobile: row.mobile }
}

/**
 * 確認帳號是啟用中的人員
 * @param {string} account
 * @param {string} field
 */
async function requireStaff (account, field) {
  const user = await db.UserData.findOne({ attributes: ['account', 'username'], where: { account, isDisabled: false } })
  if (user === null) throw new ApiError(422, '資料驗證失敗', { errors: { [field]: '人員不存在或已停用' } })
  return user
}

router.get('/', async (req, res) => {
  const q = parse(ListQuery, req.query)
  const rows = await db.IntakeRequest.findAll({
    where: q.status === 'all' ? {} : { status: q.status },
    order: [['createdAt', 'ASC'], ['id', 'ASC']],
    limit: 500
  })
  ok(res, rows, { total: rows.length })
})

router.get('/:id', async (req, res) => {
  const row = await findRequest(parse(id, req.params.id))
  const [member, openCase] = await Promise.all([
    db.Member.findOne({ where: { uid: row.memberUid } }),
    findOpenCase(row.memberUid)
  ])
  /** @type {MemberFields | null} */
  let school = null
  if (member === null) {
    try {
      school = await schoolFields(row.memberUid)
    } catch (err) {
      // 只影響畫面帶入的系級；送出安排時會再查一次
      console.error('[intake] 教務處資料查詢失敗', err)
    }
  }
  const source = member ?? school
  // 只回安排時需要的欄位，不含身分證字號、地址
  const student = source === null
    ? null
    : { name: source.name, sex: source.sex, dept: source.dept, grade: source.grade, class: source.class }
  await audit(req, res, { action: 'view', resource: 'intake', resourceId: row.id, summary: `學號 ${row.memberUid}` })
  ok(res, {
    request: row,
    student,
    openCase
  })
})

router.post('/:id/schedule', async (req, res) => {
  const requestId = parse(id, req.params.id)
  const body = parse(ScheduleBody, req.body)
  const p = getPrincipal(res)
  const row = await findRequest(requestId)
  const [counselor] = await Promise.all([
    requireStaff(body.caseAssign, 'caseAssign'),
    body.caseManage === undefined ? null : requireStaff(body.caseManage, 'caseManage')
  ])
  if (body.roomId !== null) {
    const room = await db.Room.findOne({ where: { id: body.roomId, isDisabled: false } })
    if (room === null) throw unprocessable('空間不存在或已停用')
  }
  // 交易開始前先查教務處，避免交易等待外部連線
  const hasMember = await db.Member.count({ where: { uid: row.memberUid } }) > 0
  /** @type {MemberFields | null} */
  let school = null
  if (!hasMember) {
    try {
      school = await schoolFields(row.memberUid)
    } catch (err) {
      console.error('[intake] 教務處資料查詢失敗', err)
      throw serviceUnavailable('目前無法取得教務處資料，請稍後再試')
    }
  }

  const result = await db.sequelize.transaction(async (transaction) => {
    // 以狀態當條件更新：兩人同時安排或重複送出時，只有一個會成功
    const [claimed] = await db.IntakeRequest.update(
      { status: 'scheduled', handledBy: p.account, handledAt: new Date() },
      { where: { id: requestId, status: 'pending' }, transaction })
    if (claimed === 0) throw conflict('這筆預約已經處理過了，請重新整理')

    let member = await db.Member.findOne({ where: { uid: row.memberUid }, transaction })
    const memberCreated = member === null
    if (member === null) {
      member = await db.Member.create({
        ...newMemberFields(row, school), uid: row.memberUid, marry: false, isContact: false, creator: p.account, editor: p.account
      }, { transaction })
    }

    let caseRow = await findOpenCase(row.memberUid, transaction)
    const caseCreated = caseRow === null
    const prevAssign = caseRow?.caseAssign ?? null
    if (caseRow === null) {
      /** @type {Record<string, string>} */
      const errors = {}
      if (body.memberIdentity === undefined) errors.memberIdentity = '必填'
      if (body.memberSource === undefined) errors.memberSource = '必填'
      if (Object.keys(errors).length > 0) throw new ApiError(422, '資料驗證失敗', { errors })
      caseRow = await db.CaseRecord.create({
        memberUid: member.uid,
        memberName: member.name,
        memberSex: member.sex,
        memberDept: member.dept,
        memberGrade: member.grade,
        memberClass: member.class,
        memberIdentity: body.memberIdentity,
        memberSource: body.memberSource,
        caseCreator: p.account,
        caseManage: body.caseManage ?? p.account,
        caseAssign: counselor.account,
        isClose: false
      }, { transaction })
    } else if (prevAssign !== counselor.account) {
      await db.CaseRecord.update({ caseAssign: counselor.account }, { where: { id: caseRow.id }, transaction })
    }

    const event = await db.Calendar.create({
      title: `${counselor.username}&${body.title}`,
      content: body.content,
      caserecordId: caseRow.id,
      caseAssign: counselor.account,
      roomId: body.roomId,
      start: body.start,
      end: body.end,
      allDay: false,
      creator: p.account,
      editor: p.account
    }, { transaction })
    await db.IntakeRequest.update({ caseId: caseRow.id, calendarId: event.id }, { where: { id: requestId }, transaction })

    if (prevAssign !== counselor.account) {
      notify({
        accounts: [counselor.account],
        type: 'case.assigned',
        title: `你被指派${caseCreated ? '新' : ''}個案：${caseRow.memberName ?? ''}`,
        body: '由學生預約安排',
        link: `/cases?open=${caseRow.id}`,
        actorAccount: p.account,
        transaction
      })
    }
    notify({
      accounts: [counselor.account],
      type: 'event.scheduled',
      title: `新增排程：${formatTw(body.start)}`,
      body: body.title,
      link: `/calendar?date=${dateTw(body.start)}`,
      actorAccount: p.account,
      transaction
    })
    return { caseId: caseRow.id, calendarId: event.id, caseCreated, memberCreated, reassigned: !caseCreated && prevAssign !== counselor.account }
  })

  if (result.memberCreated) await audit(req, res, { action: 'create', resource: 'member', resourceId: row.memberUid, summary: '由學生預約建立' })
  if (result.caseCreated) await audit(req, res, { action: 'create', resource: 'case', resourceId: result.caseId, summary: `學號 ${row.memberUid}；由學生預約建立` })
  if (result.reassigned) await audit(req, res, { action: 'update', resource: 'case', resourceId: result.caseId, summary: '修改：心理師' })
  await audit(req, res, { action: 'create', resource: 'event', resourceId: result.calendarId, summary: `${formatTw(body.start)}；個案 ${result.caseId}` })
  await audit(req, res, { action: 'update', resource: 'intake', resourceId: requestId, summary: '已安排初談' })
  ok(res, { caseId: result.caseId, calendarId: result.calendarId, caseCreated: result.caseCreated })
})

router.post('/:id/cancel', async (req, res) => {
  const requestId = parse(id, req.params.id)
  const p = getPrincipal(res)
  await findRequest(requestId)
  const [changed] = await db.IntakeRequest.update(
    { status: 'cancelled', handledBy: p.account, handledAt: new Date() },
    { where: { id: requestId, status: 'pending' } })
  if (changed === 0) throw conflict('這筆預約已經處理過了，請重新整理')
  await audit(req, res, { action: 'update', resource: 'intake', resourceId: requestId, summary: '取消預約' })
  noContent(res)
})

module.exports = router
