// @ts-check
'use strict'

/**
 * 空間設定頁面（資料由 /api/v1/rooms 提供）
 */

const express = require('express')
const db = require('../models')
const { ROLE } = require('../lib/roles')
const { requireRole } = require('../lib/auth/middleware')
const { parse, z } = require('../lib/validate')

const router = express.Router()

router.use(requireRole(ROLE.ADMIN))

router.get('/view', (req, res) => {
  res.render('room/view', { title: '諮商系統 空間設定' })
})

// 新增 / 修改的 modal 樣板（id = 0 表示新增）
router.get('/detailed/:id', async (req, res) => {
  const roomId = parse(z.coerce.number().int().min(0), req.params.id)
  const room = roomId === 0 ? null : await db.Room.findByPk(roomId)
  const RoomData = room ?? { id: 0, title: '', eventColor: '#3399FF', isDisabled: false }
  res.render('room/detailed', { title: '空間設定', RoomData })
})

module.exports = router
