// @ts-check
'use strict'

/**
 * /api/v1/auth：登入、登出、目前登入者
 */

const express = require('express')
const { legacyHash } = require('../../../lib/password')
const db = require('../../../models')
const { verifyCredentials } = require('../../../services/authApi')
const tokens = require('../../../lib/auth/tokens')
const { requireApiAuth, getPrincipal } = require('../../../lib/auth/middleware')
const { audit } = require('../../../lib/audit')
const { loadRoleAccess } = require('../../../lib/access')
const { ApiError } = require('../../../lib/errors')
const { ok, noContent } = require('../../../lib/respond')
const { z, parse } = require('../../../lib/validate')
const { createCaptcha, verifyCaptcha } = require('../../../lib/captcha')
const { rateLimit } = require('../../../lib/rateLimit')

const router = express.Router()

/** 登入失敗回應的最短時間（毫秒），讓各種失敗情況的回應時間一致，避免帳號列舉 */
const LOGIN_FAIL_MIN_MS = 800
/** 帳號或密碼錯誤時的統一訊息（帳號不存在、未開通、密碼錯誤都用同一句） */
const MSG_INVALID = '帳號或密碼錯誤，或尚未開通帳號。'
/** 驗證服務故障時的訊息（不可當成密碼錯誤） */
const MSG_UNAVAILABLE = '登入服務暫時無法使用，請稍後再試。'

const LoginBody = z.object({
  account: z.string().trim().max(50).default(''),
  password: z.string().max(200).default(''),
  captchaId: z.string().max(64).default(''),
  captchaCode: z.string().trim().max(10).default('')
})

/** 驗證碼錯誤（與帳密錯誤分開，前端據此把焦點移到驗證碼欄） */
const MSG_CAPTCHA = '驗證碼錯誤或已過期，請重新輸入。'

// 每個 IP 的次數限制（校內多人可能共用同一個對外 IP，上限不宜過低）
const loginLimiter = rateLimit({ name: 'login', windowMs: 5 * 60 * 1000, max: 30, message: '登入嘗試次數過多，請 5 分鐘後再試。' })
const captchaLimiter = rateLimit({ name: 'captcha', windowMs: 5 * 60 * 1000, max: 60, message: '取得驗證碼次數過多，請稍後再試。' })

/**
 * 等待到指定的最短經過時間
 * @param {number} startedAt
 * @param {number} minMs
 * @returns {Promise<void>}
 */
async function waitAtLeast (startedAt, minMs) {
  const remain = minMs - (Date.now() - startedAt)
  if (remain > 0) await new Promise(resolve => setTimeout(resolve, remain))
}

/**
 * 依條件查詢啟用中的使用者（含職稱）
 * @param {import('sequelize').WhereOptions<import('../../../models/types').UserDataAttrs>} where
 */
async function findActiveUser (where) {
  return db.UserData.findOne({ include: db.UserAuth, where: { isDisabled: false, ...where } })
}

/**
 * 回傳給前端的登入者資訊（含角色的資料範圍與權限，前端依此顯示功能）
 * @param {import('../../../lib/auth/tokens').Principal} p
 */
async function publicUser (p) {
  const access = await loadRoleAccess(p.role)
  return {
    id: p.id,
    account: p.account,
    username: p.username,
    titleName: access?.titleName ?? p.titleName,
    role: p.role,
    dataScope: access?.dataScope ?? 'assigned',
    permissions: access === null ? [] : [...access.permissions]
  }
}

// 取得驗證碼（每次送出登入後，前端都要重新取一張）
router.get('/captcha', captchaLimiter, (req, res) => {
  res.set('Cache-Control', 'no-store')
  ok(res, createCaptcha())
})

// 登入：先驗驗證碼，再驗帳密
router.post('/login', loginLimiter, async (req, res) => {
  const startedAt = Date.now()
  /**
   * @param {number} status
   * @param {string} detail
   * @param {string} reason 操作紀錄用的失敗原因（不回給前端）
   * @returns {Promise<never>}
   */
  const fail = async (status, detail, reason) => {
    await audit(req, res, { action: 'login.failed', resource: 'auth', actor: null, account: account === '' ? undefined : account, summary: reason })
    await waitAtLeast(startedAt, LOGIN_FAIL_MIN_MS)
    if (status === 400) throw new ApiError(400, '驗證碼錯誤', { detail, errors: { captchaCode: detail } })
    throw new ApiError(status, status === 401 ? '登入失敗' : '服務暫時無法使用', { detail })
  }

  const body = LoginBody.safeParse(req.body ?? {})
  const account = body.success ? body.data.account : ''
  const password = body.success ? body.data.password : ''
  const captchaId = body.success ? body.data.captchaId : ''
  const captchaCode = body.success ? body.data.captchaCode : ''

  // 1. 驗證碼（一次性：驗過即作廢）
  if (captchaId === '' || !verifyCaptcha(captchaId, captchaCode)) return fail(400, MSG_CAPTCHA, '驗證碼錯誤或已過期')
  // 2. 帳密：帳號不存在、格式錯誤、密碼錯誤都回同一訊息與狀態碼
  if (account === '' || password === '') return fail(401, MSG_INVALID, '帳號或密碼未填')

  let user
  let authStatus
  try {
    // 校內驗證 API
    const authResult = await verifyCredentials(account, password)
    authStatus = authResult
    // API 通過只比對帳號；否則改用本機密碼（本機專用帳號）
    user = authResult.status === 'success'
      ? await findActiveUser({ account })
      : await findActiveUser({ account, password: legacyHash(password) })
  } catch (err) {
    console.error('[login] 登入處理發生錯誤', err)
    return fail(503, MSG_UNAVAILABLE, '登入處理發生錯誤')
  }

  if (user === null) {
    if (authStatus.status === 'unavailable') {
      console.error(`[login] 驗證服務無法使用：${authStatus.reason}`)
      return fail(503, MSG_UNAVAILABLE, '驗證服務無法使用')
    }
    return fail(401, MSG_INVALID, '帳號或密碼錯誤、或帳號未開通／已停用')
  }

  const principal = await tokens.issueLoginTokens(res, user.get({ plain: true }), req.get('user-agent'))
  await audit(req, res, { action: 'login', resource: 'auth', actor: principal, summary: authStatus.status === 'success' ? '校內帳號驗證' : '本機密碼' })
  ok(res, await publicUser(principal))
})

// 登出：撤銷 refresh token、清除 cookie（未登入也回 204）
router.post('/logout', async (req, res) => {
  /** @type {Record<string, unknown>} */
  const cookies = req.cookies ?? {}
  const rt = cookies[tokens.COOKIE_REFRESH]
  const at = cookies[tokens.COOKIE_ACCESS]
  const who = typeof at === 'string' && at !== '' ? await tokens.verifyAccessToken(at) : null
  if (typeof rt === 'string' && rt !== '') await tokens.revokeRefreshFamily(rt)
  if (who !== null) await audit(req, res, { action: 'logout', resource: 'auth', actor: who })
  tokens.clearAuthCookies(res)
  noContent(res)
})

// 目前登入者
router.get('/me', requireApiAuth, async (req, res) => {
  ok(res, await publicUser(getPrincipal(res)))
})

module.exports = router
