// @ts-check
'use strict'

const tokens = require('./tokens')
const { unauthorized, forbidden, ApiError } = require('../errors')
const { loadRoleAccess } = require('../access')

/** @typedef {import('./tokens').Principal} Principal */
/** @typedef {import('../access').Permission} Permission */
/** @typedef {import('../access').DataScope} DataScope */

/**
 * 已驗證的登入者，含所屬角色的資料範圍與權限（每次請求由角色設定讀取，修改角色立即生效）
 * @typedef {Principal & { dataScope: DataScope, permissions: ReadonlySet<Permission> }} Actor
 */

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
 * 取得已驗證的登入者（必須在 requireApiAuth 之後使用）
 * @param {import('express').Response} res
 * @returns {Actor}
 */
function getPrincipal (res) {
  /** @type {unknown} */
  const p = res.locals.principal
  if (p === null || typeof p !== 'object') throw new ApiError(401, '尚未登入或登入已逾時')
  return /** @type {Actor} */ (p)
}

/**
 * 把登入者存到 res.locals（getPrincipal 讀取）
 * @param {import('express').Response} res
 * @param {Actor} p
 */
function setLocals (res, p) {
  res.locals.principal = p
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
  const access = await loadRoleAccess(p.role)
  // 角色已被刪除：視同沒有任何權限，只能看到空資料
  setLocals(res, {
    ...p,
    titleName: access?.titleName ?? p.titleName,
    dataScope: access?.dataScope ?? 'assigned',
    permissions: access?.permissions ?? new Set()
  })
  next()
}

/**
 * 登入者是否具備權限
 * @param {Actor} p
 * @param {Permission} perm
 * @returns {boolean}
 */
function can (p, perm) {
  return p.permissions.has(perm)
}

/**
 * 需要具備指定權限（任一即可）
 * @param {...Permission} perms
 * @returns {import('express').RequestHandler}
 */
function requirePermission (...perms) {
  return (req, res, next) => {
    const p = getPrincipal(res)
    if (!perms.some(k => p.permissions.has(k))) throw forbidden()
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

module.exports = { authenticate, getPrincipal, requireApiAuth, requirePermission, can, requireXhrForUnsafe }
