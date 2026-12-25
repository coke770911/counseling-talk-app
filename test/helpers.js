// @ts-check
'use strict'

/**
 * 測試共用：資料庫 + 種子資料 + 啟動 app + 模擬登入。
 * 預設用記憶體 SQLite；TEST_DB=mssql 時改用 .env 的 SQL Server 測試庫（npm run test:mssql）。
 * 用法：const t = await setup(); const admin = await t.login('boss'); await admin.get('/api/v1/rooms')
 */

const path = require('node:path')
const crypto = require('node:crypto')

/** 是否使用 SQL Server 測試庫 */
const useMssql = process.env.TEST_DB === 'mssql'

process.env.NODE_ENV = 'test'
if (!useMssql) process.env.SEQUELIZE_CONFIG = path.join(__dirname, 'config.test.json')
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex')
process.env.COOKIE_SECURE = 'false'
process.env.AUTH_API_KEY = 'test-key'

const { legacyHash } = require('../lib/password')
const { peekAnswerForTest } = require('../lib/captcha')
const db = require('../models')
const { ROLE } = require('../lib/roles')

/** 測試帳號（密碼一律為 pw-帳號） */
const USERS = /** @type {const} */ ([
  { id: 1, account: 'admin', username: '系統管理員', role: ROLE.ADMIN },
  { id: 2, account: 'boss', username: '總管理', role: ROLE.ADMIN },
  { id: 3, account: 'mgr', username: '個管員', role: ROLE.CASE_MANAGER },
  { id: 4, account: 'psy', username: '心理師', role: ROLE.COUNSELOR },
  { id: 5, account: 'intern', username: '實習生', role: ROLE.INTERN },
  { id: 6, account: 'psy2', username: '心理師二', role: ROLE.COUNSELOR }
])

/** 建立資料表並寫入種子資料 */
async function seed () {
  if (useMssql) {
    // 結構由 migration 建立（npm run test:db:setup），這裡只清空資料並重設自動編號
    const name = db.sequelize.getDatabaseName()
    if (!/test/i.test(name)) throw new Error(`拒絕清空非測試資料庫：${name}`)
    for (const model of Object.values(db.sequelize.models)) {
      await db.sequelize.query(`TRUNCATE TABLE [${model.getTableName()}]`)
    }
  } else {
    await db.sequelize.sync({ force: true })
    // 正式資料庫沒有外鍵約束（關聯以帳號字串對應），測試時同樣關閉
    await db.sequelize.query('PRAGMA foreign_keys = OFF')
  }
  // 角色與權限：與 migration 20261220000001 的預設相同
  const ALL = 'case.create,case.edit,case.delete,case.close,talk.manageAll,event.manageAll,report.full,room.manage,user.manage,audit.view,intake.manage'
  await db.UserAuth.bulkCreate([
    { id: 1, titleName: '總個管員', dataScope: 'all', permissions: ALL },
    { id: 2, titleName: '個管員', dataScope: 'managed', permissions: 'case.create,case.edit,case.close,event.manageAll' },
    { id: 3, titleName: '專任心理師', dataScope: 'assigned', permissions: 'case.close' },
    { id: 4, titleName: '實習心理師', dataScope: 'assigned', permissions: 'case.close' }
  ])
  require('../lib/access').invalidateRoleCache()
  await db.UserData.bulkCreate(USERS.map(u => ({
    id: u.id, account: u.account, username: u.username, password: legacyHash(`pw-${u.account}`),
    userauthId: u.role, isDisabled: false, color: '#198754', textColor: '#ffffff', tokenVersion: 0
  })))
  await db.RefLevel.bulkCreate([{ id: 1, content: '綠', colorValue: '#A6FFA6' }, { id: 2, content: '紅', colorValue: '#FF5151' }])
  await db.RefProcess.bulkCreate([{ id: 1, content: '持續晤談' }, { id: 2, content: '轉介' }])
  await db.RefIdentity.bulkCreate([{ id: 1, content: '學生' }, { id: 2, content: '教職員' }])
  await db.RefSource.bulkCreate([{ id: 1, content: '自行求助' }, { id: 2, content: '導師轉介' }])
  await db.RefTheme.bulkCreate([
    { id: 1, content: '個人', parentId: null }, { id: 2, content: '人際', parentId: null },
    { id: 3, content: '家庭', parentId: null }, { id: 4, content: '其他', parentId: null },
    { id: 11, content: '情緒', parentId: 1 }, { id: 21, content: '同儕', parentId: 2 },
    { id: 31, content: '親子', parentId: 3 }, { id: 41, content: '其他', parentId: 4 }
  ])
  await db.RefCloseItem.bulkCreate([{ id: 1, content: '問題解決' }, { id: 2, content: '畢業' }])
  await db.Room.bulkCreate([
    { id: 1, title: '諮商室一', eventColor: '#3399FF', isDisabled: false },
    { id: 2, title: '諮商室二', eventColor: '#FF9933', isDisabled: true }
  ])
}

/**
 * @typedef {object} Res
 * @property {number} status
 * @property {Headers} headers
 * @property {unknown} body 解析後的 JSON（非 JSON 時為文字）；測試檔未開 @ts-check，可直接取屬性
 */

/**
 * 有 cookie 的 HTTP 用戶端
 * @param {string} base
 */
function createClient (base) {
  /** @type {Map<string, string>} */
  const jar = new Map()

  /**
   * @param {string} method
   * @param {string} url
   * @param {{ body?: unknown, xhr?: boolean, headers?: Record<string, string> }} [opts]
   * @returns {Promise<Res>}
   */
  async function request (method, url, opts = {}) {
    /** @type {Record<string, string>} */
    const headers = { ...(opts.headers ?? {}) }
    if (opts.xhr !== false) headers['X-Requested-With'] = 'XMLHttpRequest'
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
    if (jar.size > 0) headers.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ')
    const res = await fetch(base + url, {
      method, headers, redirect: 'manual',
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body)
    })
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';')
      const i = pair.indexOf('=')
      const k = pair.slice(0, i)
      const v = pair.slice(i + 1)
      if (v === '' || /Expires=Thu, 01 Jan 1970/i.test(c)) jar.delete(k)
      else jar.set(k, v)
    }
    const text = await res.text()
    let body
    try { body = text === '' ? null : JSON.parse(text) } catch { body = text }
    return { status: res.status, headers: res.headers, body }
  }

  return {
    jar,
    request,
    /** @param {string} url @param {Parameters<typeof request>[2]} [o] */
    get: (url, o) => request('GET', url, o),
    /** @param {string} url @param {unknown} [body] @param {Parameters<typeof request>[2]} [o] */
    post: (url, body, o) => request('POST', url, { ...o, body }),
    /** @param {string} url @param {unknown} [body] @param {Parameters<typeof request>[2]} [o] */
    patch: (url, body, o) => request('PATCH', url, { ...o, body }),
    /** @param {string} url @param {unknown} [body] @param {Parameters<typeof request>[2]} [o] */
    put: (url, body, o) => request('PUT', url, { ...o, body }),
    /** @param {string} url @param {Parameters<typeof request>[2]} [o] */
    del: (url, o) => request('DELETE', url, o),
    /**
     * 取一張驗證碼並以正確答案登入（測試用）
     * @param {string} account
     * @param {string} password
     * @param {{ captchaCode?: string }} [o] 指定驗證碼（測試錯誤情況）
     */
    async loginWithCaptcha (account, password, o = {}) {
      const c = await request('GET', '/api/v1/auth/captcha')
      const id = /** @type {{ data: { id: string } }} */ (c.body).data.id
      const code = o.captchaCode ?? peekAnswerForTest(id) ?? ''
      return request('POST', '/api/v1/auth/login', { body: { account, password, captchaId: id, captchaCode: code } })
    }
  }
}

/**
 * 重建資料庫、啟動 app，回傳登入工具
 */
async function setup () {
  await seed()
  // 模擬校內驗證 API：只有 psy / ad-password 通過，其餘回帳密錯誤（改走本機密碼）
  const http = require('node:http')
  /** @type {import('node:http').Server} */
  const authMock = await new Promise(resolve => {
    const s = http.createServer((req, res) => {
      let raw = ''
      req.on('data', (c) => { raw += c })
      req.on('end', () => {
        const b = JSON.parse(raw || '{}')
        const okLogin = b.Account === 'psy' && b.Password === 'ad-password'
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(okLogin
          ? { Ok: true, Result: 'True 登入成功', Code: 'OK', DisplayName: '心理師' }
          : { Ok: false, Result: 'Fail', Code: 'INVALID_CREDENTIALS', DisplayName: '' }))
      })
    })
    s.listen(0, () => resolve(s))
  })
  const mockAddr = authMock.address()
  if (mockAddr === null || typeof mockAddr === 'string') throw new Error('無法啟動模擬驗證 API')
  process.env.AUTH_API_URL = `http://127.0.0.1:${mockAddr.port}/api.php`

  const app = require('../app')
  /** @type {import('node:http').Server} */
  const server = await new Promise(resolve => { const s = app.listen(0, () => resolve(s)) })
  const addr = server.address()
  if (addr === null || typeof addr === 'string') throw new Error('無法取得測試埠號')
  const base = `http://127.0.0.1:${addr.port}`
  return {
    db,
    base,
    /** 未登入的用戶端 */
    anon: () => createClient(base),
    /**
     * 以測試帳號登入
     * @param {typeof USERS[number]['account']} account
     */
    async login (account) {
      const c = createClient(base)
      const r = await c.loginWithCaptcha(account, `pw-${account}`)
      if (r.status !== 200) throw new Error(`登入失敗 ${account}: ${r.status} ${JSON.stringify(r.body)}`)
      return c
    },
    async close () {
      await new Promise(resolve => server.close(() => resolve(undefined)))
      await new Promise(resolve => authMock.close(() => resolve(undefined)))
      await db.sequelize.close()
    }
  }
}

module.exports = { setup, USERS }
