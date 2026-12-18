// @ts-check
'use strict'

/**
 * /api/v1/me/notifications：目前登入者的站內通知
 */

const express = require('express')
const { Op } = require('sequelize')
const db = require('../../../models')
const { getPrincipal } = require('../../../lib/auth/middleware')
const { notFound } = require('../../../lib/errors')
const { ok, noContent, paginate } = require('../../../lib/respond')
const { z, parse, id, pagination } = require('../../../lib/validate')

const router = express.Router()

/**
 * @param {import('../../../models/types').NotificationAttrs} n
 */
function toDto (n) {
  return {
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body ?? '',
    link: n.link,
    readAt: n.readAt,
    createdAt: n.createdAt
  }
}

// 清單（新到舊），meta 帶總數與未讀數
router.get('/', async (req, res) => {
  const q = parse(pagination.extend({ unreadOnly: z.enum(['true', 'false']).optional() }), req.query)
  const p = getPrincipal(res)
  /** @type {import('sequelize').WhereOptions<import('../../../models/types').NotificationAttrs>} */
  const where = q.unreadOnly === 'true' ? { userId: p.id, readAt: null } : { userId: p.id }
  const pg = paginate({ page: q.page ?? 1, pageSize: Math.min(q.pageSize ?? 20, 100) })
  const [{ rows, count }, unread] = await Promise.all([
    db.Notification.findAndCountAll({ where, order: [['createdAt', 'DESC'], ['id', 'DESC']], ...pg.options }),
    db.Notification.count({ where: { userId: p.id, readAt: null } })
  ])
  ok(res, rows.map(r => toDto(r.get({ plain: true }))), { ...pg.meta(count), unread })
})

// 未讀數量（鈴鐺定時查詢）
router.get('/unread-count', async (req, res) => {
  const p = getPrincipal(res)
  res.set('Cache-Control', 'no-store')
  ok(res, { count: await db.Notification.count({ where: { userId: p.id, readAt: null } }) })
})

// 全部標為已讀
router.post('/read-all', async (req, res) => {
  const p = getPrincipal(res)
  await db.Notification.update({ readAt: new Date() }, { where: { userId: p.id, readAt: null } })
  noContent(res)
})

// 單筆標為已讀（重複呼叫不改變已讀時間）
router.post('/:id/read', async (req, res) => {
  const p = getPrincipal(res)
  const nid = parse(id, req.params.id)
  const n = await db.Notification.findOne({ attributes: ['id'], where: { id: nid, userId: p.id } })
  if (n === null) throw notFound()
  await db.Notification.update({ readAt: new Date() }, { where: { id: nid, userId: p.id, readAt: { [Op.is]: null } } })
  noContent(res)
})

module.exports = router
