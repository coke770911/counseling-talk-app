// @ts-check
'use strict'

/**
 * 登入頁（登入、登出改由 /api/v1/auth 處理）
 */

const express = require('express')
const { authenticate } = require('../lib/auth/middleware')

const router = express.Router()

router.get('/', async (req, res) => {
  // 已登入就直接進行事曆
  const p = await authenticate(req, res)
  if (p !== null) { res.redirect('/calendar/view'); return }
  res.render('login', { title: '諮商系統' })
})

module.exports = router
