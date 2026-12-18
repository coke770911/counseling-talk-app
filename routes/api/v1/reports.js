// @ts-check
'use strict'

/**
 * /api/v1/reports：統計報表（呼叫 SQL Server 預存程序，參數一律以 replacements 傳入）
 */

const express = require('express')
const { QueryTypes } = require('sequelize')
const db = require('../../../models')
const { ROLE } = require('../../../lib/roles')
const { requireRole } = require('../../../lib/auth/middleware')
const { ok } = require('../../../lib/respond')
const { z, parse } = require('../../../lib/validate')

const router = express.Router()

/** YYYY-MM-DD */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式須為 YYYY-MM-DD')
  .refine(v => !Number.isNaN(Date.parse(v)), { message: '日期格式錯誤' })

const DateRange = z.object({ from: day, to: day })
  .refine(v => v.from <= v.to, { message: '開始日期不可晚於結束日期', path: ['to'] })

/** 學期：民國年 + 1/2，例如 1141 */
const SemesterQuery = z.object({ semester: z.string().regex(/^\d{2,3}[12]$/, '學期格式錯誤（例如 1141）') })

/**
 * 執行預存程序並回傳資料列
 * @param {string} sql
 * @param {Record<string, string>} replacements
 * @returns {Promise<object[]>}
 */
async function runProc (sql, replacements) {
  return db.sequelize.query(sql, { replacements, type: QueryTypes.SELECT })
}

// 依學群、系所統計諮商人數人次（所有登入角色）
router.get('/dept-talk-counts', async (req, res) => {
  const q = parse(DateRange, req.query)
  const rows = await runProc('[dbo].[getDeptTalkCount] :sdate , :edate ;', { sdate: q.from, edate: q.to })
  ok(res, rows, { total: rows.length })
})

// 以下限 ADMIN
router.get('/talk-records', requireRole(ROLE.ADMIN), async (req, res) => {
  const q = parse(DateRange, req.query)
  const rows = await runProc('[dbo].[getTalkAllRecord] :sdate , :edate ;', { sdate: q.from, edate: q.to })
  ok(res, rows, { total: rows.length })
})

router.get('/cases', requireRole(ROLE.ADMIN), async (req, res) => {
  const q = parse(DateRange, req.query)
  const rows = await runProc('[dbo].[getCaseAllRecord] :sdate , :edate ;', { sdate: q.from, edate: q.to })
  ok(res, rows, { total: rows.length })
})

router.get('/psy-leaves', requireRole(ROLE.ADMIN), async (req, res) => {
  const q = parse(SemesterQuery, req.query)
  const rows = await runProc('[dbo].[getPsyLeaveRecord] :smtr ;', { smtr: q.semester })
  ok(res, rows, { total: rows.length })
})

module.exports = router
