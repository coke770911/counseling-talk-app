// @ts-check
'use strict'

/**
 * /api/v1 路由總表
 * 規範：
 * - 資源用複數名詞、id 放路徑；GET 讀取、POST 新增（201 + Location）、PATCH 部分更新、DELETE 刪除（204）
 * - 成功：{ data, meta? }；失敗：application/problem+json（RFC 9457）
 * - 輸入一律用 zod 驗證；寫入類請求需帶 X-Requested-With: XMLHttpRequest
 */

const express = require('express')
const { requireApiAuth } = require('../../../lib/auth/middleware')
const { notFound } = require('../../../lib/errors')

const router = express.Router()

// 不需登入
router.use('/auth', require('./auth'))

// 以下皆需登入
router.use(requireApiAuth)
router.use('/me', require('./me'))
router.use('/lookups', require('./lookups'))
router.use('/rooms', require('./rooms'))
router.use('/users', require('./users'))
router.use('/roles', require('./roles'))
router.use('/events', require('./events'))
router.use('/cases', require('./cases'))
router.use('/intake-requests', require('./intake-requests'))
router.use('/members', require('./members'))
router.use('/reports', require('./reports'))
router.use('/audit-logs', require('./audit-logs'))
// 晤談紀錄同時提供 /talk-records 與 /cases/:caseId/talk-records，內部路徑自行帶前綴
router.use('/', require('./talk-records'))

// 未定義的 API
router.use((req, res) => { throw notFound(`沒有這個 API：${req.method} ${req.originalUrl}`) })

module.exports = router
