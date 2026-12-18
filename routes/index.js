// @ts-check
const express = require('express')
const router = express.Router()
const db = require('../models')
const md5 = require('md5')
const { verifyCredentials } = require('../services/authApi')

/** 登入失敗回應的最短時間（毫秒），讓各種失敗情況的回應時間一致，避免帳號列舉 */
const LOGIN_FAIL_MIN_MS = 800
/** 帳號或密碼錯誤時的統一訊息（帳號不存在、未開通、密碼錯誤都用同一句） */
const MSG_INVALID = '帳號或密碼錯誤，或尚未開通帳號。'
/** 驗證服務故障時的訊息（不可當成密碼錯誤） */
const MSG_UNAVAILABLE = '登入服務暫時無法使用，請稍後再試。'

router.use((req, res, next) => {
  res.locals.user = req.session
  next()
})

router.get('/test', function (req, res, next) {
  res.render('index', { title: '諮商系統' })
})

router.get('/', function (req, res, next) {
  res.render('login', { title: '諮商系統' })
})

/**
 * 等待到指定的最短經過時間
 * @param {number} startedAt Date.now() 的起始時間
 * @param {number} minMs
 * @returns {Promise<void>}
 */
async function waitAtLeast (startedAt, minMs) {
  const remain = minMs - (Date.now() - startedAt)
  if (remain > 0) await new Promise(resolve => setTimeout(resolve, remain))
}

/**
 * 依條件查詢啟用中的使用者（含權限資料）
 * @param {Record<string, unknown>} where
 */
async function findActiveUser (where) {
  return db.UserData.findOne({
    include: db.UserAuth,
    where: { isDisabled: false, ...where }
  })
}

// 登入控制
router.post('/login', async function (req, res, next) {
  const startedAt = Date.now()
  /** @type {string} */
  const account = typeof req.body.account === 'string' ? req.body.account.trim() : ''
  /** @type {string} */
  const password = typeof req.body.password === 'string' ? req.body.password : ''

  /**
   * 統一的失敗回應
   * @param {number} status
   * @param {string} message
   */
  const fail = async (status, message) => {
    await waitAtLeast(startedAt, LOGIN_FAIL_MIN_MS)
    res.status(status).render('login', { title: '諮商系統登入', Message: message, account })
  }

  try {
    if (account === '' || password === '') {
      await fail(401, MSG_INVALID)
      return
    }

    // 1. 校內驗證 API
    const authResult = await verifyCredentials(account, password)

    // 2. 依驗證結果查本機帳號：API 通過只比對帳號；否則改用本機密碼（本機專用帳號）
    const userData = authResult.status === 'success'
      ? await findActiveUser({ account })
      : await findActiveUser({ account, password: md5(password) })

    if (!userData) {
      if (authResult.status === 'unavailable') {
        console.error(`[login] 驗證服務無法使用：${authResult.reason}`)
        await fail(503, MSG_UNAVAILABLE)
      } else {
        await fail(401, MSG_INVALID)
      }
      return
    }

    // 3. 重新產生 session，避免 session fixation
    req.session.regenerate(err => {
      if (err) { next(err); return }
      req.session.login = true
      req.session.account = userData.account
      req.session.username = userData.username
      req.session.titlename = userData.UserAuth.dataValues.titleName
      req.session.auth = userData.UserAuthId
      req.session.save(saveErr => {
        if (saveErr) { next(saveErr); return }
        res.redirect('/calendar/view')
      })
    })
  } catch (err) {
    console.error('[login] 登入處理發生錯誤', err)
    await fail(503, MSG_UNAVAILABLE)
  }
})

// 登出控制
router.get('/logout', function (req, res, next) {
  req.session.destroy(() => {
    res.render('login', { title: '登入畫面', Message: '已登出！' })
  })
})

module.exports = router
