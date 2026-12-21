// @ts-check
'use strict'

/**
 * /api/v1/events：行事曆事件（FullCalendar 使用）
 */

const express = require('express')
const { Op } = require('sequelize')
const db = require('../../../models')
const { getPrincipal } = require('../../../lib/auth/middleware')
const { audit } = require('../../../lib/audit')
const { notFound, forbidden, unprocessable } = require('../../../lib/errors')
const { ok, created, noContent } = require('../../../lib/respond')
const { z, parse, id, bool, dateTime, text, requiredText } = require('../../../lib/validate')

const { notify, formatTw, dateTw } = require('../../../lib/notify')

const router = express.Router()

/** 每週重複的上限（週數） */
const MAX_WEEK_REPEAT = 52

/** @typedef {import('../../../lib/auth/middleware').Actor} Principal */
/** @typedef {import('../../../models/types').CalendarAttrs} CalendarAttrs */
/** @typedef {import('../../../models/types').UserDataAttrs} UserDataAttrs */

/**
 * 回傳給前端的事件格式（FullCalendar 欄位）
 * @typedef {object} EventDto
 * @property {number} id
 * @property {string} title
 * @property {string | null} content
 * @property {Date} start
 * @property {Date | null} end
 * @property {boolean} allDay
 * @property {number | null} resourceId 空間 id（FullCalendar resource）
 * @property {string | null} color 指派心理師的顏色
 * @property {string | null} textColor
 * @property {number | null} caserecordId
 * @property {string | null} caseAssign
 * @property {string} creator
 * @property {boolean} editable 目前登入者可否拖拉／刪除
 */

/** 可為 null 的 id：0、'0'、''、'null'、null 都視為 null */
const nullableId = z.union([z.null(), z.literal(''), z.literal('null'), z.coerce.number().int().min(0)])
  .transform(v => (v === null || v === '' || v === 'null' || v === 0) ? null : v)

/** 可為 null 的日期：null、''、'null' 視為 null */
const nullableDate = z.union([z.null(), z.literal(''), z.literal('null'), dateTime])
  .transform(v => (v === null || v === '' || v === 'null') ? null : new Date(v))

const ListQuery = z.object({
  start: dateTime,
  end: dateTime
})

const CreateBody = z.object({
  title: requiredText(200),
  content: text(255).optional().default(''),
  start: dateTime.transform(v => new Date(v)),
  end: nullableDate.optional().default(null),
  allDay: bool.default(false),
  caserecordId: nullableId.optional().default(null),
  caseAssign: text(20).optional().default('').transform(v => v === '' ? null : v),
  roomId: nullableId.optional().default(null),
  weekrepeat: z.coerce.number().int().min(0).max(MAX_WEEK_REPEAT, `最多重複 ${MAX_WEEK_REPEAT} 週`).default(0)
})

const PatchBody = z.object({
  start: dateTime.transform(v => new Date(v)),
  end: nullableDate,
  allDay: bool,
  resourceId: nullableId
}).partial()

/**
 * 可否修改／刪除事件：具備 event.manageAll 權限、建立者、被指派的心理師
 * @param {Principal} p
 * @param {Pick<CalendarAttrs, 'creator' | 'caseAssign'>} ev
 * @returns {boolean}
 */
function canModify (p, ev) {
  return p.permissions.has('event.manageAll') || ev.creator === p.account || ev.caseAssign === p.account
}

/** 查詢事件時一併取得指派心理師的顏色 */
const includeAssign = [{ association: 'refcaseAssign', attributes: ['username', 'color', 'textColor'] }]

/**
 * 舊資料以 0 表示「沒有」：轉成 null，避免前端拿 0 去查個案／空間
 * @param {number | null | undefined} v
 * @returns {number | null}
 */
function idOrNull (v) {
  return typeof v === 'number' && v > 0 ? v : null
}

/**
 * @param {CalendarAttrs & { refcaseAssign?: Pick<UserDataAttrs, 'username' | 'color' | 'textColor'> | null }} ev
 * @param {Principal} p
 * @returns {EventDto}
 */
function toDto (ev, p) {
  return {
    id: ev.id,
    title: ev.title,
    content: ev.content,
    start: ev.start,
    end: ev.end,
    allDay: Boolean(ev.allDay),
    resourceId: idOrNull(ev.roomId),
    color: ev.refcaseAssign?.color ?? null,
    textColor: ev.refcaseAssign?.textColor ?? null,
    caserecordId: idOrNull(ev.caserecordId),
    caseAssign: ev.caseAssign,
    creator: ev.creator,
    editable: canModify(p, ev)
  }
}

/**
 * 取單一事件（含指派心理師）
 * @param {number} eventId
 * @param {import('sequelize').Transaction} [transaction]
 */
async function findEvent (eventId, transaction) {
  const ev = await db.Calendar.findOne({ where: { id: eventId }, include: includeAssign, transaction })
  if (ev === null) throw notFound()
  return ev
}

// 清單：start 落在 [start, end) 之間的事件
router.get('/', async (req, res) => {
  const p = getPrincipal(res)
  const q = parse(ListQuery, req.query)
  const rows = await db.Calendar.findAll({
    include: includeAssign,
    where: { start: { [Op.gte]: new Date(q.start), [Op.lt]: new Date(q.end) } },
    order: [['start', 'ASC']]
  })
  const data = rows.map(r => toDto(r.get({ plain: true }), p))
  ok(res, data, { total: data.length })
})

router.get('/:id', async (req, res) => {
  const p = getPrincipal(res)
  const ev = await findEvent(parse(id, req.params.id))
  ok(res, toDto(ev.get({ plain: true }), p))
})

// 新增（可每週重複）；同一個交易內：檢查個案、更新個案的指派心理師、批次建立事件
router.post('/', async (req, res) => {
  const p = getPrincipal(res)
  const body = parse(CreateBody, req.body)
  if (body.end !== null && body.end < body.start) throw unprocessable('結束時間不可早於開始時間')

  const createdIds = await db.sequelize.transaction(async (transaction) => {
    /** @type {string} */
    let title = body.title
    if (body.caseAssign !== null) {
      const assignee = await db.UserData.findOne({ where: { account: body.caseAssign, isDisabled: false }, transaction })
      if (assignee === null) throw unprocessable('指派的心理師不存在或已停用')
      title = `${assignee.username}&${title}`
    }
    if (body.caserecordId !== null) {
      const caseRecord = await db.CaseRecord.findByPk(body.caserecordId, { transaction })
      if (caseRecord === null) throw unprocessable('個案不存在')
      if (body.caseAssign !== null) {
        if (caseRecord.caseAssign !== body.caseAssign) {
          notify({
            accounts: [body.caseAssign],
            type: 'case.assigned',
            title: `你被指派個案：${caseRecord.memberName ?? ''}`,
            body: '由行事曆排程時指派',
            link: `/cases?open=${caseRecord.id}`,
            actorAccount: p.account,
            transaction
          })
        }
        await db.CaseRecord.update({ caseAssign: body.caseAssign }, { where: { id: body.caserecordId }, transaction })
      }
    }
    if (body.roomId !== null) {
      const room = await db.Room.findOne({ where: { id: body.roomId, isDisabled: false }, transaction })
      if (room === null) throw unprocessable('空間不存在或已停用')
    }

    const WEEK_MS = 7 * 24 * 60 * 60 * 1000
    const rows = []
    for (let i = 0; i <= body.weekrepeat; i++) {
      rows.push({
        title,
        content: body.content,
        caserecordId: body.caserecordId,
        caseAssign: body.caseAssign,
        roomId: body.roomId,
        start: new Date(body.start.getTime() + i * WEEK_MS),
        end: body.end === null ? null : new Date(body.end.getTime() + i * WEEK_MS),
        allDay: body.allDay,
        creator: p.account,
        editor: p.account
      })
    }
    const createdRows = await db.Calendar.bulkCreate(rows, { transaction })
    if (body.caseAssign !== null) {
      const times = body.weekrepeat > 0 ? `，每週重複共 ${body.weekrepeat + 1} 次` : ''
      notify({
        accounts: [body.caseAssign],
        type: 'event.scheduled',
        title: `新增排程：${formatTw(body.start)}`,
        body: `${body.title}${times}`,
        link: `/calendar?date=${dateTw(body.start)}`,
        actorAccount: p.account,
        transaction
      })
    }
    return createdRows.map(r => r.id)
  })

  const events = await db.Calendar.findAll({ where: { id: createdIds }, include: includeAssign, order: [['start', 'ASC']] })
  const data = events.map(e => toDto(e.get({ plain: true }), p))
  await audit(req, res, {
    action: 'create', resource: 'event', resourceId: createdIds[0],
    summary: `${formatTw(body.start)}${body.weekrepeat > 0 ? `，每週重複共 ${body.weekrepeat + 1} 次` : ''}${body.caserecordId !== null ? `；個案 ${body.caserecordId}` : ''}`
  })
  created(res, `/api/v1/events/${createdIds[0]}`, data)
})

// 拖拉移動：只改時間、全天、空間
router.patch('/:id', async (req, res) => {
  const p = getPrincipal(res)
  const eventId = parse(id, req.params.id)
  const body = parse(PatchBody, req.body)
  const ev = await findEvent(eventId)
  if (!canModify(p, ev)) throw forbidden()

  /** @type {Partial<CalendarAttrs>} */
  const changes = { editor: p.account }
  if (body.start !== undefined) changes.start = body.start
  if (body.end !== undefined) changes.end = body.end
  if (body.allDay !== undefined) changes.allDay = body.allDay
  if (body.resourceId !== undefined) changes.roomId = body.resourceId
  const newStart = changes.start ?? ev.start
  const newEnd = changes.end === undefined ? ev.end : changes.end
  if (newEnd !== null && newEnd < newStart) throw unprocessable('結束時間不可早於開始時間')

  const before = { start: ev.start, roomId: ev.roomId }
  await ev.update(changes)
  const fresh = await findEvent(eventId)
  const moved = before.start.getTime() !== fresh.start.getTime() || before.roomId !== fresh.roomId
  /** @type {string[]} */
  const fields = []
  if (before.start.getTime() !== fresh.start.getTime()) fields.push(`時間 ${formatTw(before.start)} → ${formatTw(fresh.start)}`)
  if (before.roomId !== fresh.roomId) fields.push('空間')
  await audit(req, res, { action: 'update', resource: 'event', resourceId: eventId, summary: fields.length === 0 ? '調整時間長度或全天' : fields.join('；') })
  if (moved) {
    notify({
      accounts: [fresh.caseAssign, fresh.creator],
      type: 'event.changed',
      title: `排程異動：${fresh.title}`,
      body: `${formatTw(before.start)} → ${formatTw(fresh.start)}`,
      link: `/calendar?date=${dateTw(fresh.start)}`,
      actorAccount: p.account
    })
  }
  ok(res, toDto(fresh.get({ plain: true }), p))
})

router.delete('/:id', async (req, res) => {
  const p = getPrincipal(res)
  const ev = await findEvent(parse(id, req.params.id))
  if (!canModify(p, ev)) throw forbidden()
  await ev.destroy()
  await audit(req, res, { action: 'delete', resource: 'event', resourceId: ev.id, summary: `原定 ${formatTw(ev.start)}` })
  notify({
    accounts: [ev.caseAssign, ev.creator],
    type: 'event.cancelled',
    title: `排程取消：${ev.title}`,
    body: `原定 ${formatTw(ev.start)}`,
    link: `/calendar?date=${dateTw(ev.start)}`,
    actorAccount: p.account
  })
  noContent(res)
})

// 匯出 router（給 /api/v1 掛載），並附上 canModify 供頁面判斷按鈕顯示
module.exports = Object.assign(router, { canModify })
