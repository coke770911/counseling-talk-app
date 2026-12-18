// @ts-check
'use strict'

const tokens = require('./tokens')
const { unauthorized, forbidden, ApiError } = require('../errors')

/** @typedef {import('./tokens').Principal} Principal */

/**
 * 從 cookie 取得登入者：access token 有效就直接用；
 * 過期或不存在時，若有 refresh token 則自動輪替（對前端透明）。
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @returns {Promise<Principal | null>}
 */
async function authenticate (req, res) {
  /** @type {Record<string, unknown>} */
  const cookies = req.cookies ?? {}
  const at = cookies[tokens.COOKIE_ACCESS]
  if (typeof at === 'string' && at !== '') {
    const p = await tokens.verifyAccessToken(at)
    if (p !== null) return p
  }
  const rt = cookies[tokens.COOKIE_REFRESH]
  if (typeof rt === 'string' && rt !== '') {
    const p = await tokens.rotateRefreshToken(res, rt, req.get('user-agent'))
    if (p !== null) return p
  }
  if (at !== undefined || rt !== undefined) tokens.clearAuthCookies(res)
  return null
}

/**
 * 取得已驗證的登入者（必須在 requireApiAuth / requirePageAuth 之後使用）
 * @param {import('express').Response} res
 * @returns {Principal}
 */
function getPrincipal (res) {
  /** @type {unknown} */
  const p = res.locals.principal
  if (p === null || typeof p !== 'object') throw new ApiError(401, '尚未登入或登入已逾時')
  return /** @type {Principal} */ (p)
}

/**
 * 設定頁面樣板使用的 user（沿用舊欄位名稱，layout.pug 不用改）
 * @param {import('express').Response} res
 * @param {Principal} p
 */
function setLocals (res, p) {
  res.locals.principal = p
  res.locals.user = { account: p.account, username: p.username, titlename: p.titleName, auth: p.role }
}

/**
 * API 用：未登入回 401（problem+json）
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
async function requireApiAuth (req, res, next) {
  const p = await authenticate(req, res)
  if (p === null) throw unauthorized()
  setLocals(res, p)
  next()
}

/**
 * 頁面用：未登入導回登入頁
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
async function requirePageAuth (req, res, next) {
  const p = await authenticate(req, res)
  if (p === null) {
    // 頁面片段（axios 載入的 modal 樣板）回 401，讓前端處理；一般頁面導回登入頁
    if (req.xhr) { res.status(401).send('尚未登入或登入已逾時'); return }
    res.redirect('/')
    return
  }
  setLocals(res, p)
  next()
}

/**
 * 限制角色
 * @param {...number} roles 允許的角色代碼
 * @returns {import('express').RequestHandler}
 */
function requireRole (...roles) {
  return (req, res, next) => {
    const p = getPrincipal(res)
    if (!roles.includes(p.role)) throw forbidden()
    next()
  }
}

/**
 * CSRF 防護：API 的寫入類請求必須帶 X-Requested-With: XMLHttpRequest
 * （跨站表單無法帶自訂 Header；搭配 SameSite=Strict cookie）
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {void}
 */
function requireXhrForUnsafe (req, res, next) {
  const safe = req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS'
  if (!safe && req.get('x-requested-with') !== 'XMLHttpRequest') {
    throw forbidden('缺少 X-Requested-With 標頭')
  }
  next()
}

module.exports = { authenticate, getPrincipal, requireApiAuth, requirePageAuth, requireRole, requireXhrForUnsafe }
