// @ts-check
'use strict'

/**
 * 結案紀錄頁面（資料由 /api/v1/cases/:id/closure 提供）
 */

const express = require('express')
const date = require('date-and-time')
const db = require('../models')
const { getPrincipal } = require('../lib/auth/middleware')
const { unprocessable } = require('../lib/errors')
const { parse, id, z } = require('../lib/validate')
const { findCaseInScope } = require('./api/v1/cases')

const router = express.Router()

// 結案紀錄表（尚未結案時為填寫表單，已結案時可查詢、修改、列印）
router.get('/view', async (req, res) => {
  const q = parse(z.object({ CaseRecordId: id }), req.query)
  const p = getPrincipal(res)
  const caseId = q.CaseRecordId

  const CaseRecordData = await findCaseInScope(p, caseId)

  const [closure, talks, RefCloseItem, themes] = await Promise.all([
    db.CloseRecord.findOne({ include: [{ association: 'refkeyinUser', attributes: ['username'] }], where: { caseId } }),
    db.TalkRecord.findAll({ attributes: ['keyinDate'], where: { caseId }, order: [['keyinDate', 'ASC']] }),
    db.RefCloseItem.findAll({ order: [['id', 'ASC']] }),
    db.RefTheme.findAll({ order: [['id', 'ASC']] })
  ])

  // 沒有晤談紀錄不可結案
  if (talks.length === 0) throw unprocessable('尚未有晤談紀錄，無法結案')

  /** @type {import('../models/types').CloseRecordAttrs & { refkeyinUser?: { username: string } } | null} */
  const plain = closure === null ? null : closure.get({ plain: true })
  const CloseRecordData = {
    id: plain?.id ?? 0,
    caseId,
    closeReason: plain?.closeReason ?? 0,
    refTheme: (plain?.refTheme ?? '').split(',').filter(s => s !== ''),
    evaluationAnalysis: plain?.evaluationAnalysis ?? '',
    targetAchievement: plain?.targetAchievement ?? '',
    processed: plain?.processed ?? '',
    futureAdvice: plain?.futureAdvice ?? '',
    keinUsername: plain?.refkeyinUser?.username ?? p.username,
    dateStart: date.format(talks[0].keyinDate, 'YYYY-MM'),
    dateEnd: date.format(talks[talks.length - 1].keyinDate, 'YYYY-MM')
  }

  /** @param {number} parentId */
  const group = (parentId) => themes.filter(t => t.parentId === parentId)

  res.render('close/closerecord_view', {
    title: '結案紀錄表',
    CaseRecordData,
    CloseRecordData,
    RefCloseItem,
    ThemeGroup1: group(1),
    ThemeGroup2: group(2),
    ThemeGroup3: group(3),
    ThemeGroup4: group(4)
  })
})

module.exports = router
