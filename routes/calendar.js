// @ts-check
'use strict'

/**
 * 行事曆頁面與 modal 片段（資料由 /api/v1/events 提供）
 */

const express = require('express')
const { Op } = require('sequelize')
const db = require('../models')
const { SYSTEM_USER_ID } = require('../lib/roles')
const { getPrincipal } = require('../lib/auth/middleware')
const { notFound } = require('../lib/errors')
const { z, parse, id, bool, dateTime } = require('../lib/validate')
const { canModify } = require('./api/v1/events')

const router = express.Router()

// 行事曆主畫面（所有登入角色都可新增；個別事件能否拖拉由 API 回傳的 editable 決定）
router.get('/view', (req, res) => {
  res.render('calendar/calendar_view', { title: '行事曆', isEdit: true })
})

const DetailedQuery = z.object({
  start: dateTime,
  end: dateTime,
  allDay: bool.default(false),
  resourceId: z.coerce.number().int().min(0).default(0)
})

// 新增事件的 modal 片段（讀取用 GET）
router.get('/detailed', async (req, res) => {
  const q = parse(DetailedQuery, req.query)
  const [UserData, CaseRecordList, RoomData] = await Promise.all([
    db.UserData.findAll({
      attributes: ['id', 'account', 'username', 'isDisabled'],
      include: [{ model: db.UserAuth, attributes: ['id', 'titleName'] }],
      where: { isDisabled: false, id: { [Op.ne]: SYSTEM_USER_ID } },
      order: [[db.UserAuth, 'id', 'DESC']]
    }),
    db.CaseRecord.findAll({
      include: [
        { association: 'refcaseManage', attributes: ['username'] },
        { association: 'refcaseAssign', attributes: ['username'] }
      ],
      where: { isClose: false },
      order: [['updatedAt', 'DESC']]
    }),
    db.Room.findAll({ where: { isDisabled: false }, order: [['id', 'ASC']] })
  ])

  const CalendarData = {
    start: new Date(q.start).toISOString(),
    end: new Date(q.end).toISOString(),
    allDay: q.allDay,
    resourceId: q.resourceId
  }
  res.render('calendar/calendar_detailed', { title: '新增事件', UserData, RoomData, CalendarData, CaseRecordList })
})

// 事件資訊 modal 片段
router.get('/info/:id', async (req, res) => {
  const p = getPrincipal(res)
  const CalendarData = await db.Calendar.findOne({
    include: [
      { association: 'refcaseAssign', attributes: ['username'] },
      { association: 'refcaseCreator', attributes: ['username'] },
      db.CaseRecord,
      db.Room
    ],
    where: { id: parse(id, req.params.id) }
  })
  if (CalendarData === null) throw notFound()
  res.render('calendar/calendar_info', { CalendarData, canModify: canModify(p, CalendarData) })
})

module.exports = router
