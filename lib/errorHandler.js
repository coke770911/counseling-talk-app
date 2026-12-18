// @ts-check
'use strict'

const { ApiError } = require('./errors')

/**
 * 問題詳情（RFC 9457）
 * @typedef {{ type: string, title: string, status: number, detail?: string, instance?: string, errors?: Record<string, string> }} Problem
 */

/**
 * 把任何錯誤轉成 Problem；未知錯誤一律 500，不外洩內部訊息。
 * @param {unknown} err
 * @returns {Problem}
 */
function toProblem (err) {
  if (err instanceof ApiError) {
    /** @type {Problem} */
    const p = { type: 'about:blank', title: err.title, status: err.status }
    if (err.detail !== undefined) p.detail = err.detail
    if (err.errors !== undefined) p.errors = err.errors
    return p
  }
  if (err !== null && typeof err === 'object') {
    const e = /** @type {{ name?: unknown, type?: unknown, status?: unknown, expose?: unknown, message?: unknown }} */ (err)
    // body-parser：JSON 格式錯誤、內容過大
    if (e.type === 'entity.parse.failed') return { type: 'about:blank', title: '請求格式錯誤', status: 400, detail: 'JSON 格式錯誤' }
    if (e.type === 'entity.too.large') return { type: 'about:blank', title: '請求內容過大', status: 413 }
    // Sequelize：唯一約束、外鍵
    if (e.name === 'SequelizeUniqueConstraintError') return { type: 'about:blank', title: '資料衝突', status: 409, detail: '資料已存在' }
    if (e.name === 'SequelizeForeignKeyConstraintError') return { type: 'about:blank', title: '資料衝突', status: 409, detail: '資料仍被其他紀錄引用' }
    // http-errors（例如 404）
    if (typeof e.status === 'number' && e.status >= 400 && e.status < 500 && e.expose === true) {
      return { type: 'about:blank', title: typeof e.message === 'string' ? e.message : '請求錯誤', status: e.status }
    }
  }
  return { type: 'about:blank', title: '伺服器發生錯誤', status: 500 }
}

/**
 * Express 錯誤處理器：/api 回 problem+json，頁面回錯誤頁
 * @type {import('express').ErrorRequestHandler}
 */
function errorHandler (err, req, res, next) {
  const problem = toProblem(err)
  if (problem.status >= 500 && !(err instanceof ApiError)) console.error(`[${req.method} ${req.originalUrl}]`, err)
  if (res.headersSent) { next(err); return }

  if (req.originalUrl.startsWith('/api/')) {
    problem.instance = req.originalUrl
    res.status(problem.status).type('application/problem+json').json(problem)
    return
  }
  res.locals.message = problem.title
  res.locals.error = req.app.get('env') === 'development' ? err : {}
  res.status(problem.status)
  res.render('error')
}

module.exports = { errorHandler, toProblem }
