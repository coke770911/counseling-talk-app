// @ts-check
'use strict'

/**
 * /api/v1/lookups：下拉選單用的參考資料（很少變動，快取 5 分鐘）
 */

const express = require('express')
const { Op } = require('sequelize')
const db = require('../../../models')
const { SYSTEM_USER_ID } = require('../../../lib/roles')
const { ok } = require('../../../lib/respond')
const { z, parse } = require('../../../lib/validate')

const router = express.Router()

const CACHE_MS = 5 * 60 * 1000
/** @type {Map<string, { at: number, value: unknown }>} */
const cache = new Map()

/**
 * 取快取，過期才重新查詢
 * @template T
 * @param {string} key
 * @param {() => Promise<T>} load
 * @returns {Promise<T>}
 */
async function cached (key, load) {
  const hit = cache.get(key)
  if (hit !== undefined && Date.now() - hit.at < CACHE_MS) return /** @type {T} */ (hit.value)
  const value = await load()
  cache.set(key, { at: Date.now(), value })
  return value
}

/** 參考資料表對照 */
const TABLES = /** @type {const} */ ({
  levels: 'RefLevel',
  processes: 'RefProcess',
  identities: 'RefIdentity',
  sources: 'RefSource',
  'close-items': 'RefCloseItem'
})

for (const [path, model] of Object.entries(TABLES)) {
  router.get(`/${path}`, async (req, res) => {
    const rows = await cached(path, () => db[model].findAll({ order: [['id', 'ASC']] }).then(r => r.map(x => x.get({ plain: true }))))
    ok(res, rows)
  })
}

// 主題（可依 parentId 篩選）
router.get('/themes', async (req, res) => {
  const q = parse(z.object({ parentId: z.coerce.number().int().positive().optional() }), req.query)
  const all = await cached('themes', () => db.RefTheme.findAll({ order: [['id', 'ASC']] }).then(r => r.map(x => x.get({ plain: true }))))
  ok(res, q.parentId === undefined ? all : all.filter(t => t.parentId === q.parentId))
})

// 可指派的人員（啟用中、排除系統帳號）
router.get('/staff', async (req, res) => {
  const rows = await db.UserData.findAll({
    attributes: ['id', 'account', 'username', 'color', 'textColor'],
    include: [{ model: db.UserAuth, attributes: ['id', 'titleName'] }],
    where: { isDisabled: false, id: { [Op.ne]: SYSTEM_USER_ID } },
    order: [[db.UserAuth, 'id', 'DESC'], ['id', 'ASC']]
  })
  ok(res, rows)
})

module.exports = router
