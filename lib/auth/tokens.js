// @ts-check
'use strict'

/**
 * JWT access token 與 refresh token 的簽發、驗證、輪替、撤銷。
 *
 * - access token：JWT（HS256），有效 15 分鐘，放 httpOnly cookie `at`
 * - refresh token：隨機字串，有效 7 天，放 httpOnly cookie `rt`，資料庫只存 SHA-256 雜湊
 * - 每次使用 refresh token 都換新一組（輪替，記 rotatedAt）；舊的若在寬限期後又被使用，視為外洩，整個 family 撤銷
 * - 登出、改密碼、停用帳號則直接撤銷（記 revokedAt），沒有寬限期
 */

const crypto = require('node:crypto')
const { SignJWT, jwtVerify, errors: joseErrors } = require('jose')
const { Op } = require('sequelize')
const db = require('../../models')

const ACCESS_TTL_SEC = 15 * 60
const REFRESH_TTL_SEC = 7 * 24 * 60 * 60
/** 輪替後，舊 refresh token 仍可換 access token 的寬限秒數（同時發出多個請求時避免誤判為外洩） */
const ROTATION_GRACE_SEC = 30
const ISSUER = 'counseling-talk-app'
const AUDIENCE = 'counseling-talk-app'

const COOKIE_ACCESS = 'at'
const COOKIE_REFRESH = 'rt'

/**
 * 登入者資訊（放在 JWT 內，也供頁面顯示）
 * @typedef {object} Principal
 * @property {number} id UserData.id
 * @property {string} account 帳號
 * @property {string} username 姓名
 * @property {string} titleName 職稱
 * @property {number} role 角色代碼（UserAuth.id）
 * @property {number} ver tokenVersion
 */

/** @returns {Uint8Array} */
function getSecret () {
  const secret = process.env.JWT_SECRET ?? ''
  if (secret.length < 32) {
    throw new Error('JWT_SECRET 未設定或長度不足 32 字元，請在 .env 設定')
  }
  return new TextEncoder().encode(secret)
}

/** @returns {boolean} */
function cookieSecure () {
  const v = process.env.COOKIE_SECURE
  if (v === 'true') return true
  if (v === 'false') return false
  return process.env.NODE_ENV === 'production'
}

/**
 * @param {number} maxAgeSec
 * @returns {import('express').CookieOptions}
 */
function cookieOptions (maxAgeSec) {
  return {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: 'strict',
    path: '/',
    maxAge: maxAgeSec * 1000
  }
}

/** @param {string} token */
function hashToken (token) {
  return crypto.createHash('sha256').update(token).digest('hex')
}

/**
 * 由資料庫的使用者資料建立 Principal
 * @param {import('../../models/types').UserDataAttrs} user
 * @returns {Principal}
 */
function toPrincipal (user) {
  return {
    id: user.id,
    account: user.account,
    username: user.username,
    titleName: user.UserAuth?.titleName ?? '',
    role: user.userauthId,
    ver: user.tokenVersion ?? 0
  }
}

/**
 * 簽發 access token
 * @param {Principal} p
 * @returns {Promise<string>}
 */
async function signAccessToken (p) {
  return new SignJWT({ account: p.account, name: p.username, title: p.titleName, role: p.role, ver: p.ver })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(p.id))
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TTL_SEC}s`)
    .sign(getSecret())
}

/**
 * 驗證 access token，失敗（含過期）回傳 null
 * @param {string} token
 * @returns {Promise<Principal | null>}
 */
async function verifyAccessToken (token) {
  try {
    const { payload } = await jwtVerify(token, getSecret(), { issuer: ISSUER, audience: AUDIENCE, algorithms: ['HS256'] })
    const id = Number(payload.sub)
    if (!Number.isInteger(id) || typeof payload.account !== 'string' || typeof payload.role !== 'number') return null
    return {
      id,
      account: payload.account,
      username: typeof payload.name === 'string' ? payload.name : '',
      titleName: typeof payload.title === 'string' ? payload.title : '',
      role: payload.role,
      ver: typeof payload.ver === 'number' ? payload.ver : 0
    }
  } catch (err) {
    if (err instanceof joseErrors.JOSEError) return null
    throw err
  }
}

/**
 * 查詢啟用中的使用者（含職稱）
 * @param {number} id
 */
async function findActiveUserById (id) {
  return db.UserData.findOne({ include: db.UserAuth, where: { id, isDisabled: false } })
}

/**
 * 建立新的 refresh token 並存入資料庫
 * @param {number} userId
 * @param {string} familyId
 * @param {string | undefined} userAgent
 * @returns {Promise<string>} 明碼 token（只回給瀏覽器，不落地）
 */
async function createRefreshToken (userId, familyId, userAgent) {
  const token = crypto.randomBytes(32).toString('base64url')
  await db.RefreshToken.create({
    userId,
    tokenHash: hashToken(token),
    familyId,
    expiresAt: new Date(Date.now() + REFRESH_TTL_SEC * 1000),
    rotatedAt: null,
    revokedAt: null,
    userAgent: (userAgent ?? '').slice(0, 255)
  })
  return token
}

/**
 * 寫入 access / refresh cookie
 * @param {import('express').Response} res
 * @param {string} accessToken
 * @param {string | null} refreshToken null 表示不更新 refresh cookie
 */
function setAuthCookies (res, accessToken, refreshToken) {
  res.cookie(COOKIE_ACCESS, accessToken, cookieOptions(ACCESS_TTL_SEC))
  if (refreshToken !== null) res.cookie(COOKIE_REFRESH, refreshToken, cookieOptions(REFRESH_TTL_SEC))
}

/** @param {import('express').Response} res */
function clearAuthCookies (res) {
  const { maxAge: _maxAge, ...opts } = cookieOptions(0)
  res.clearCookie(COOKIE_ACCESS, opts)
  res.clearCookie(COOKIE_REFRESH, opts)
}

/**
 * 登入成功：簽發一組新 token（新的 family）並寫入 cookie
 * @param {import('express').Response} res
 * @param {import('../../models/types').UserDataAttrs} user
 * @param {string | undefined} userAgent
 * @returns {Promise<Principal>}
 */
async function issueLoginTokens (res, user, userAgent) {
  const principal = toPrincipal(user)
  const refreshToken = await createRefreshToken(user.id, crypto.randomUUID(), userAgent)
  setAuthCookies(res, await signAccessToken(principal), refreshToken)
  return principal
}

/**
 * 只簽發 access token（不更新 refresh cookie）
 * @param {import('express').Response} res
 * @param {number} userId
 * @returns {Promise<Principal | null>}
 */
async function issueAccessOnly (res, userId) {
  const user = await findActiveUserById(userId)
  if (user === null) return null
  const principal = toPrincipal(user.get({ plain: true }))
  setAuthCookies(res, await signAccessToken(principal), null)
  return principal
}

/**
 * 用 refresh token 換新的一組 token（輪替）。失敗回傳 null。
 * @param {import('express').Response} res
 * @param {string} refreshToken
 * @param {string | undefined} userAgent
 * @returns {Promise<Principal | null>}
 */
async function rotateRefreshToken (res, refreshToken, userAgent) {
  const record = await db.RefreshToken.findOne({ where: { tokenHash: hashToken(refreshToken) } })
  if (record === null) return null
  const now = new Date()
  if (record.expiresAt <= now) return null

  // 已撤銷（登出、改密碼、停用、偵測到外洩）：一律無效
  if (record.revokedAt !== null) return null

  // 已輪替過的舊 token
  if (record.rotatedAt !== null) {
    const ageSec = (now.getTime() - record.rotatedAt.getTime()) / 1000
    if (ageSec > ROTATION_GRACE_SEC) {
      // 寬限期後還被使用：可能外洩，撤銷整個 family
      await db.RefreshToken.update({ revokedAt: now }, { where: { familyId: record.familyId, revokedAt: { [Op.is]: null } } })
      return null
    }
    // 寬限期內（同時發出的請求）：只發 access token，不再輪替
    return issueAccessOnly(res, record.userId)
  }

  // 條件式更新：只有一個請求能成功輪替這個 token，避免同時輪替產生兩組
  const [affected] = await db.RefreshToken.update(
    { rotatedAt: now },
    { where: { id: record.id, rotatedAt: { [Op.is]: null }, revokedAt: { [Op.is]: null } } }
  )
  if (affected === 0) {
    // 被另一個同時進來的請求搶先輪替了：比照寬限期處理
    return issueAccessOnly(res, record.userId)
  }
  const user = await findActiveUserById(record.userId)
  if (user === null) return null
  const principal = toPrincipal(user.get({ plain: true }))
  const newRefresh = await createRefreshToken(record.userId, record.familyId, userAgent)
  setAuthCookies(res, await signAccessToken(principal), newRefresh)
  return principal
}

/**
 * 撤銷 refresh token 所屬的整個 family（登出）
 * @param {string} refreshToken
 */
async function revokeRefreshFamily (refreshToken) {
  const record = await db.RefreshToken.findOne({ where: { tokenHash: hashToken(refreshToken) } })
  if (record === null) return
  await db.RefreshToken.update({ revokedAt: new Date() }, { where: { familyId: record.familyId, revokedAt: { [Op.is]: null } } })
}

/**
 * 撤銷某使用者所有 refresh token（停用帳號、改權限、改密碼時呼叫，並遞增 tokenVersion）
 * @param {number} userId
 * @param {import('sequelize').Transaction} [transaction]
 */
async function revokeAllForUser (userId, transaction) {
  await db.UserData.increment('tokenVersion', { where: { id: userId }, transaction })
  await db.RefreshToken.update({ revokedAt: new Date() }, { where: { userId, revokedAt: { [Op.is]: null } }, transaction })
}

module.exports = {
  COOKIE_ACCESS,
  COOKIE_REFRESH,
  getSecret,
  verifyAccessToken,
  issueLoginTokens,
  rotateRefreshToken,
  revokeRefreshFamily,
  revokeAllForUser,
  clearAuthCookies
}
