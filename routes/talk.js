// @ts-check
'use strict'

/**
 * 晤談紀錄頁面（資料由 /api/v1/talk-records 提供）
 * - GET /talk/listview
 * - GET /talk/view?CaseRecordId=&RecordId=&CalendarId=   RecordId = 0 表示新增
 */

const express = require('express')
const date = require('date-and-time')
const db = require('../models')
const { ROLE } = require('../lib/roles')
const { getPrincipal } = require('../lib/auth/middleware')
const { ApiError, notFound, forbidden } = require('../lib/errors')
const { z, parse } = require('../lib/validate')
const talkApi = require('./api/v1/talk-records')

const router = express.Router()

router.get('/listview', (req, res) => {
  res.render('talkrecord/talkrecord_list', { title: '晤談紀錄清單' })
})

const ViewQuery = z.object({
  CaseRecordId: z.coerce.number().int().min(0).default(0),
  RecordId: z.coerce.number().int().min(0).default(0),
  CalendarId: z.coerce.number().int().min(0).default(0)
})

// 晤談紀錄填寫／檢視
router.get('/view', async (req, res) => {
  const q = parse(ViewQuery, req.query)
  const p = getPrincipal(res)

  /** 表單預設值（新增） */
  let TalkRecordData = {
    id: 0,
    caseId: q.CaseRecordId,
    keyinUser: p.account,
    keyinDate: date.format(new Date(), 'YYYY-MM-DD[T]HH:mm'),
    refProcessesId: 0,
    refLevelId: 0,
    /** @type {string[]} */
    refTheme: [],
    talkContent: '',
    processPlan: ''
  }

  if (q.RecordId !== 0) {
    const record = await talkApi.findInScope(q.RecordId, p)
    if (record === null) throw notFound('找不到晤談紀錄')
    TalkRecordData = {
      id: record.id,
      caseId: record.caseId,
      keyinUser: record.keyinUser,
      keyinDate: date.format(new Date(record.keyinDate), 'YYYY-MM-DD[T]HH:mm'),
      refProcessesId: record.refProcessesId,
      refLevelId: record.refLevelId,
      refTheme: String(record.refTheme ?? '').split(',').filter(s => s !== ''),
      talkContent: record.talkContent ?? '',
      processPlan: record.processPlan ?? ''
    }
  }

  // 個案基本資料
  const CaseRecordData = await db.CaseRecord.findOne({
    include: [
      {
        association: 'refMember',
        include: [
          { association: 'refCreator', attributes: ['username'] },
          { association: 'refEditor', attributes: ['username'] }
        ]
      },
      { association: 'refcaseCreator', attributes: ['username'] },
      { association: 'refcaseManage', attributes: ['username'] },
      { association: 'refcaseAssign', attributes: ['username'] },
      { association: 'refIdentity' },
      { association: 'refSource' }
    ],
    where: { id: TalkRecordData.caseId }
  })
  if (CaseRecordData === null) throw notFound('找不到個案資料')

  if (TalkRecordData.id === 0) {
    if (!talkApi.canWriteCase(CaseRecordData, p)) throw forbidden('只有該個案的個管員或指派的心理師可以填寫')
    if (CaseRecordData.isClose) throw new ApiError(409, '已結案無法再填寫晤談紀錄。')
  }
  const canEdit = TalkRecordData.id !== 0 &&
    talkApi.canModifyRecord(TalkRecordData, CaseRecordData, p)

  // 參考資料（同時查詢）
  const [caseLevel, caseProcess, ThemeGroup1, ThemeGroup2, ThemeGroup3, ThemeGroup4] = await Promise.all([
    db.RefLevel.findAll({ order: [['id', 'ASC']] }),
    db.RefProcess.findAll({ order: [['id', 'ASC']] }),
    db.RefTheme.findAll({ where: { parentId: 1 }, order: [['id', 'ASC']] }),
    db.RefTheme.findAll({ where: { parentId: 2 }, order: [['id', 'ASC']] }),
    db.RefTheme.findAll({ where: { parentId: 3 }, order: [['id', 'ASC']] }),
    db.RefTheme.findAll({ where: { parentId: 4 }, order: [['id', 'ASC']] })
  ])

  res.render('talkrecord/talkrecord_view', {
    title: '晤談記錄建檔',
    CaseRecordData,
    TalkRecordData,
    CalendarId: q.CalendarId,
    canEdit,
    isAdmin: p.role === ROLE.ADMIN,
    caseLevel,
    caseProcess,
    ThemeGroup1,
    ThemeGroup2,
    ThemeGroup3,
    ThemeGroup4
  })
})

module.exports = router
