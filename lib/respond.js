// @ts-check
'use strict'

/**
 * 統一的成功回應格式：{ data, meta? }
 * @typedef {{ total?: number, page?: number, pageSize?: number, unread?: number, read?: number }} Meta
 */

/**
 * 200 回傳資料
 * @param {import('express').Response} res
 * @param {unknown} data
 * @param {Meta} [meta]
 */
function ok (res, data, meta) {
  res.status(200).json(meta === undefined ? { data } : { data, meta })
}

/**
 * 201 已建立，附 Location
 * @param {import('express').Response} res
 * @param {string} location 新資源的網址
 * @param {unknown} data
 */
function created (res, location, data) {
  res.status(201).location(location).json({ data })
}

/**
 * 204 無內容
 * @param {import('express').Response} res
 */
function noContent (res) {
  res.status(204).end()
}

/**
 * 依分頁參數套用 limit/offset，回傳 Sequelize 選項與 meta 建構函式。
 * 未提供 page 時不分頁。
 * @param {{ page?: number, pageSize?: number }} q
 * @returns {{ options: { limit?: number, offset?: number }, meta: (total: number) => Meta }}
 */
function paginate (q) {
  if (q.page === undefined) {
    return { options: {}, meta: (total) => ({ total }) }
  }
  const pageSize = q.pageSize ?? 50
  const page = q.page
  return {
    options: { limit: pageSize, offset: (page - 1) * pageSize },
    meta: (total) => ({ total, page, pageSize })
  }
}

module.exports = { ok, created, noContent, paginate }
