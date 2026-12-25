// @ts-check
require('dotenv').config({ quiet: true })
const express = require('express')
const fs = require('node:fs')
const path = require('node:path')
const cookieParser = require('cookie-parser')
const logger = require('morgan')
const { requireXhrForUnsafe } = require('./lib/auth/middleware')
const { getSecret } = require('./lib/auth/tokens')
const { errorHandler } = require('./lib/errorHandler')
const { notFound } = require('./lib/errors')
const { environmentKind, markEnvironment } = require('./lib/environment')

// 啟動時檢查 JWT_SECRET，設定錯誤就不要啟動
getSecret()

/**
 * TRUST_PROXY → Express 的 trust proxy 設定
 * - 未設定：1（前面一層反向代理）
 * - 數字：代理層數；0 表示沒有代理
 * - 其他：代理的 IP／網段，逗號分隔（例如只信任反向代理伺服器的位址）
 * @param {string | undefined} raw
 * @returns {number | string}
 */
function trustProxySetting (raw) {
  const v = (raw ?? '').trim()
  if (v === '') return 1
  if (/^\d+$/.test(v)) return Number(v)
  return v
}

const app = express()

// 在反向代理之後：信任代理送來的 X-Forwarded-For／X-Forwarded-Proto，才能取得使用者真正的 IP
// （登入次數限制、操作紀錄都依 IP）。TRUST_PROXY 可設代理層數（預設 1）或代理的 IP（逗號分隔）
app.set('trust proxy', trustProxySetting(process.env.TRUST_PROXY))
app.disable('x-powered-by')

if (process.env.NODE_ENV !== 'test') app.use(logger(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'))
app.use(express.json({ limit: '1mb' }))
app.use(cookieParser())

// 給其他系統呼叫的 API（以金鑰驗證、不使用 cookie，所以不需要 X-Requested-With）
app.use('/api/v1/external', require('./routes/api/v1/external'))

// RESTful API
app.use('/api/v1', requireXhrForUnsafe, require('./routes/api/v1'))
app.use('/api', (req, res, next) => { next(notFound('找不到 API')) })

// 舊版頁面網址 → 新版（書籤與舊連結仍可使用）
/** @type {Record<string, string>} */
const LEGACY = {
  '/calendar/view': '/calendar',
  '/member/listview': '/members',
  '/case/listview': '/cases',
  '/talk/listview': '/talks',
  '/report/DeptRecord': '/reports/dept',
  '/report/TalkAllRecord': '/reports/talks',
  '/report/CaseAllRecord': '/reports/cases',
  '/report/PsyLeaveRecord': '/reports/psy-leaves',
  '/users/view': '/admin/users',
  '/room/view': '/admin/rooms'
}
app.get(Object.keys(LEGACY), (req, res) => { res.redirect(301, LEGACY[req.path]) })

// Vue 前端（由 frontend/ 編譯到 public/：npm run build）
const distDir = path.join(__dirname, 'public')
const indexHtml = path.join(distDir, 'index.html')
/** 非正式環境時，首頁會加上標記讓前端顯示環境提醒 */
const environment = environmentKind(process.env.NODE_ENV, process.env.DB_NAME)
// 帶雜湊檔名的資源可長期快取；index.html 每次都要重新確認
app.use('/assets', express.static(path.join(distDir, 'assets'), { immutable: true, maxAge: '1y' }))
// 找不到的資源檔回 404，不要落到前端路由
app.use('/assets', (req, res, next) => { next(notFound()) })
app.use(express.static(distDir, { index: false, maxAge: '1h' }))

// 其他 GET 一律交給前端路由（History 模式）
app.get(/^(?!\/api\/).*/, (req, res, next) => {
  if (!fs.existsSync(indexHtml)) {
    res.status(503).type('text/plain; charset=utf-8').send('前端尚未建置，請先執行 npm run build。')
    return
  }
  res.set('Cache-Control', 'no-cache')
  if (environment === 'production') {
    res.sendFile(indexHtml, (err) => { if (err) next(err) })
    return
  }
  fs.readFile(indexHtml, 'utf8', (err, html) => {
    if (err) { next(err); return }
    res.type('html').send(markEnvironment(html, environment))
  })
})

app.use((req, res, next) => { next(notFound()) })
app.use(errorHandler)

module.exports = app
