// @ts-check
require('dotenv').config()
const express = require('express')
const path = require('node:path')
const cookieParser = require('cookie-parser')
const logger = require('morgan')
const createError = require('http-errors')
const { requirePageAuth, requireXhrForUnsafe } = require('./lib/auth/middleware')
const { getSecret } = require('./lib/auth/tokens')
const { errorHandler } = require('./lib/errorHandler')

// 啟動時檢查 JWT_SECRET，設定錯誤就不要啟動
getSecret()

const app = express()

// 在 IIS 反向代理之後，信任第一層代理（取得正確的協定與來源 IP）
app.set('trust proxy', 1)
app.disable('x-powered-by')

// view engine setup
app.set('views', path.join(__dirname, 'views'))
app.set('view engine', 'pug')

app.use(logger(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'))
app.use(express.json({ limit: '1mb' }))
app.use(cookieParser())
app.use(express.static(path.join(__dirname, 'public')))

// 前端程式庫（直接由 node_modules 提供）
app.use('/javascripts/bootstrap', express.static(path.join(__dirname, 'node_modules/bootstrap/dist/js')))
app.use('/stylesheets/bootstrap', express.static(path.join(__dirname, 'node_modules/bootstrap/dist/css')))
app.use('/javascripts/tabulator-tables', express.static(path.join(__dirname, 'node_modules/tabulator-tables/dist/js')))
app.use('/stylesheets/tabulator-tables', express.static(path.join(__dirname, 'node_modules/tabulator-tables/dist/css')))
app.use('/javascripts/fullcalendar', express.static(path.join(__dirname, 'node_modules/fullcalendar')))
app.use('/javascripts/sweetalert2', express.static(path.join(__dirname, 'node_modules/sweetalert2/dist')))
app.use('/stylesheets/sweetalert2', express.static(path.join(__dirname, 'node_modules/sweetalert2/dist')))
app.use('/javascripts/axios', express.static(path.join(__dirname, 'node_modules/axios/dist')))

// RESTful API
app.use('/api/v1', requireXhrForUnsafe, require('./routes/api/v1'))

// 頁面（伺服器端產生，之後改由 Vue 取代）
app.use('/', require('./routes/index'))
app.use('/calendar', requirePageAuth, require('./routes/calendar'))
app.use('/room', requirePageAuth, require('./routes/room'))
app.use('/member', requirePageAuth, require('./routes/member'))
app.use('/case', requirePageAuth, require('./routes/case'))
app.use('/talk', requirePageAuth, require('./routes/talk'))
app.use('/close', requirePageAuth, require('./routes/close'))
app.use('/report', requirePageAuth, require('./routes/report'))
app.use('/users', requirePageAuth, require('./routes/users'))

// catch 404 and forward to error handler
app.use((req, res, next) => { next(createError(404)) })

app.use(errorHandler)

module.exports = app
