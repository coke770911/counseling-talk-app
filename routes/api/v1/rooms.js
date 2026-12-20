// @ts-check
'use strict'

/**
 * /api/v1/rooms：諮商空間
 */

const express = require('express')
const db = require('../../../models')
const { requirePermission, getPrincipal } = require('../../../lib/auth/middleware')
const { audit, changedFields, changeSummary } = require('../../../lib/audit')

/** 操作紀錄：空間欄位名稱 */
const ROOM_FIELD_LABELS = { title: '名稱', eventColor: '顏色', isDisabled: '停用狀態' }
const { notFound, forbidden, conflict } = require('../../../lib/errors')
const { ok, created, noContent } = require('../../../lib/respond')
const { z, parse, id, bool, requiredText, color } = require('../../../lib/validate')

const router = express.Router()

/** 修改用（全部選填，不套預設值） */
const RoomPatch = z.object({
  title: requiredText(20),
  eventColor: color,
  isDisabled: bool
}).partial()

/** 新增用 */
const RoomCreate = z.object({
  title: requiredText(20),
  eventColor: color,
  isDisabled: bool.default(false)
})

/**
 * 名稱不可重複（資料庫另有唯一索引把關）
 * @param {string} title
 * @param {number} [exceptId]
 */
async function assertTitleUnique (title, exceptId) {
  const dup = await db.Room.findOne({ where: { title } })
  if (dup !== null && dup.id !== exceptId) throw conflict('空間名稱已存在')
}

// 清單：預設只回啟用中的空間；管理者可加 ?includeDisabled=true 取得全部
router.get('/', async (req, res) => {
  const q = parse(z.object({ includeDisabled: bool.optional() }), req.query)
  const p = getPrincipal(res)
  if (q.includeDisabled === true && !p.permissions.has('room.manage')) throw forbidden()
  const rows = await db.Room.findAll({
    where: q.includeDisabled === true ? {} : { isDisabled: false },
    order: [['id', 'ASC']]
  })
  ok(res, rows, { total: rows.length })
})

router.get('/:id', async (req, res) => {
  const roomId = parse(id, req.params.id)
  const room = await db.Room.findByPk(roomId)
  if (room === null) throw notFound()
  ok(res, room)
})

router.post('/', requirePermission('room.manage'), async (req, res) => {
  const body = parse(RoomCreate, req.body)
  await assertTitleUnique(body.title)
  const room = await db.Room.create(body)
  await audit(req, res, { action: 'create', resource: 'room', resourceId: room.id, summary: room.title })
  created(res, `/api/v1/rooms/${room.id}`, room)
})

router.patch('/:id', requirePermission('room.manage'), async (req, res) => {
  const roomId = parse(id, req.params.id)
  const body = parse(RoomPatch, req.body)
  const room = await db.Room.findByPk(roomId)
  if (room === null) throw notFound()
  if (body.title !== undefined) await assertTitleUnique(body.title, roomId)
  const fields = changedFields(room.get({ plain: true }), body, ROOM_FIELD_LABELS)
  const title = room.title
  await room.update(body)
  await audit(req, res, { action: 'update', resource: 'room', resourceId: roomId, summary: `${title}；${changeSummary(fields)}` })
  ok(res, room)
})

router.delete('/:id', requirePermission('room.manage'), async (req, res) => {
  const roomId = parse(id, req.params.id)
  const deleted = await db.Room.destroy({ where: { id: roomId } })
  if (deleted === 0) throw notFound()
  await audit(req, res, { action: 'delete', resource: 'room', resourceId: roomId })
  noContent(res)
})

module.exports = router
