// @ts-check
'use strict'

/**
 * 統計報表頁面（資料由 /api/v1/reports 提供）
 */

const express = require('express')
const { ROLE } = require('../lib/roles')
const { requireRole } = require('../lib/auth/middleware')

const router = express.Router()

/**
 * 產生最近 6 個學年度的學期清單（民國年 + 1/2），由新到舊
 * @param {Date} [now]
 * @returns {string[]}
 */
function recentSemesters (now = new Date()) {
  const taiwanYear = now.getFullYear() - 1911
  /** @type {string[]} */
  const semesters = []
  for (let year = taiwanYear; year >= taiwanYear - 5; year--) {
    semesters.push(`${year}2`, `${year}1`)
  }
  return semesters.sort((a, b) => b.localeCompare(a))
}

// 依學群、系所統計諮商人數人次（所有登入角色）
router.get('/DeptRecord', (req, res) => {
  res.render('report/DeptRecord', { title: '統計報表' })
})

router.get('/TalkAllRecord', requireRole(ROLE.ADMIN), (req, res) => {
  res.render('report/TalkAllRecord', { title: '晤談紀錄原始資料' })
})

router.get('/CaseAllRecord', requireRole(ROLE.ADMIN), (req, res) => {
  res.render('report/CaseAllRecord', { title: '個案紀錄原始資料' })
})

router.get('/PsyLeaveRecord', requireRole(ROLE.ADMIN), (req, res) => {
  res.render('report/PsyLeaveRecord', { title: '心理假紀錄', semesters: recentSemesters() })
})

module.exports = router
