// @ts-check
'use strict'

/**
 * /api/v1/audit-logs：操作紀錄
 * - GET /        查詢（需「查看操作紀錄」權限）
 * - GET /meta    動作與對象的中文名稱
 * - POST /exports 前端匯出 Excel 後回報（匯出在瀏覽器產生檔案，伺服器只能由前端告知）
 */

const express = require('express')
const { Op } = require('sequelize')
const db = require('../../../models')
const { requirePermission } = require('../../../lib/auth/middleware')
const { audit, ACTION_LABELS, RESOURCE_LABELS } = require('../../../lib/audit')
const { ok, noContent, paginate } = require('../../../lib/respond')
const { z, parse, text, pagination } = require('../../../lib/validate')

const router = express.Router()

/** YYYY-MM-DD（台灣時間） */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式須為 YYYY-MM-DD')
  .refine(v => !Number.isNaN(Date.parse(v)), { message: '日期格式錯誤' })

const actionKeys = /** @type {[keyof typeof ACTION_LABELS, ...(keyof typeof ACTION_LABELS)[]]} */ (
  /** @type {unknown} */ (Object.keys(ACTION_LABELS)))
const resourceKeys = /** @type {[keyof typeof RESOURCE_LABELS, ...(keyof typeof RESOURCE_LABELS)[]]} */ (
  /** @type {unknown} */ (Object.keys(RESOURCE_LABELS)))

const ListQuery = pagination.extend({
  from: day.optional(),
  to: day.optional(),
  account: z.string().trim().max(50).optional(),
  action: z.enum(actionKeys).optional(),
  resource: z.enum(resourceKeys).optional(),
  resourceId: z.string().trim().max(50).optional(),
  q: z.string().trim().max(100).optional()
}).refine(v => v.from === undefined || v.to === undefined || v.from <= v.to, { message: '開始日期不可晚於結束日期', path: ['to'] })

/** 前端匯出回報：只接受「匯出」，對象限報表、行事曆、使用者清單 */
const ExportBody = z.object({
  resource: z.enum(['report', 'calendar', 'user']),
  summary: text(200)
})

/**
 * 台灣日期 00:00 的 UTC 時間
 * @param {string} ymd
 * @returns {Date}
 */
function twDayStart (ymd) {
  return new Date(`${ymd}T00:00:00+08:00`)
}

router.get('/meta', requirePermission('audit.view'), (req, res) => {
  ok(res, { actions: ACTION_LABELS, resources: RESOURCE_LABELS })
})

router.get('/', requirePermission('audit.view'), async (req, res) => {
  const q = parse(ListQuery, req.query)
  /** @type {import('sequelize').WhereOptions[]} */
  const conditions = []
  if (q.from !== undefined) conditions.push({ createdAt: { [Op.gte]: twDayStart(q.from) } })
  if (q.to !== undefined) conditions.push({ createdAt: { [Op.lt]: new Date(twDayStart(q.to).getTime() + 86_400_000) } })
  if (q.account !== undefined && q.account !== '') conditions.push({ account: q.account })
  if (q.action !== undefined) conditions.push({ action: q.action })
  if (q.resource !== undefined) conditions.push({ resource: q.resource })
  if (q.resourceId !== undefined && q.resourceId !== '') conditions.push({ resourceId: q.resourceId })
  if (q.q !== undefined && q.q !== '') {
    const like = `%${q.q.replace(/[\\%_[]/g, c => `[${c}]`)}%`
    conditions.push({ [Op.or]: [{ summary: { [Op.like]: like } }, { username: { [Op.like]: like } }, { account: { [Op.like]: like } }] })
  }
  const pg = paginate(q)
  const { rows, count } = await db.AuditLog.findAndCountAll({
    where: { [Op.and]: conditions },
    order: [['createdAt', 'DESC'], ['id', 'DESC']],
    ...pg.options
  })
  ok(res, rows, pg.meta(count))
})

router.post('/exports', async (req, res) => {
  const body = parse(ExportBody, req.body)
  await audit(req, res, { action: 'export', resource: body.resource, summary: body.summary })
  noContent(res)
})

module.exports = router
