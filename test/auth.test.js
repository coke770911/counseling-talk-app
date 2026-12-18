'use strict'

const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { setup } = require('./helpers')

/** @type {Awaited<ReturnType<typeof setup>>} */
let t
before(async () => { t = await setup() })
after(async () => { await t.close() })

test('登入成功：設定 at / rt cookie（httpOnly、SameSite=Strict）並回傳使用者', async () => {
  const c = t.anon()
  const r = await c.post('/api/v1/auth/login', { account: 'mgr', password: 'pw-mgr' })
  assert.equal(r.status, 200)
  assert.equal(r.body.data.account, 'mgr')
  assert.equal(r.body.data.role, 2)
  const cookies = r.headers.getSetCookie().join('\n')
  assert.match(cookies, /at=.*HttpOnly/i)
  assert.match(cookies, /rt=.*HttpOnly/i)
  assert.match(cookies, /SameSite=Strict/i)
  const me = await c.get('/api/v1/auth/me')
  assert.equal(me.status, 200)
  assert.equal(me.body.data.username, '個管員')
})

test('登入失敗：帳號不存在與密碼錯誤回同一訊息、同一狀態碼、回應時間 >= 800ms', async () => {
  const c = t.anon()
  const t0 = Date.now()
  const a = await c.post('/api/v1/auth/login', { account: 'nobody', password: 'x' })
  const t1 = Date.now()
  const b = await c.post('/api/v1/auth/login', { account: 'mgr', password: 'wrong' })
  const t2 = Date.now()
  assert.equal(a.status, 401)
  assert.equal(b.status, 401)
  assert.equal(a.body.detail, b.body.detail)
  assert.equal(a.headers.get('content-type'), 'application/problem+json; charset=utf-8')
  assert.ok(t1 - t0 >= 790 && t2 - t1 >= 790)
})

test('校內驗證 API 通過時只比對帳號（不需本機密碼）', async () => {
  const c = t.anon()
  const r = await c.post('/api/v1/auth/login', { account: 'psy', password: 'ad-password' })
  assert.equal(r.status, 200)
  assert.equal(r.body.data.account, 'psy')
})

test('驗證服務故障且本機密碼不符 → 503，不當成密碼錯誤', async () => {
  const saved = process.env.AUTH_API_URL
  process.env.AUTH_API_URL = 'http://127.0.0.1:9/down'
  try {
    const c = t.anon()
    const r = await c.post('/api/v1/auth/login', { account: 'mgr', password: 'wrong' })
    assert.equal(r.status, 503)
    // 本機密碼正確時仍可登入
    assert.equal((await c.post('/api/v1/auth/login', { account: 'mgr', password: 'pw-mgr' })).status, 200)
  } finally {
    process.env.AUTH_API_URL = saved
  }
})

test('未登入呼叫 API 回 401 problem+json；頁面導回登入頁', async () => {
  const c = t.anon()
  const r = await c.get('/api/v1/rooms')
  assert.equal(r.status, 401)
  assert.equal(r.body.status, 401)
  const page = await c.get('/calendar/view', { xhr: false })
  assert.equal(page.status, 302)
  assert.equal(page.headers.get('location'), '/')
})

test('CSRF：寫入類 API 沒有 X-Requested-With 回 403', async () => {
  const c = t.anon()
  const r = await c.post('/api/v1/auth/login', { account: 'mgr', password: 'pw-mgr' }, { xhr: false })
  assert.equal(r.status, 403)
})

test('access token 過期時自動用 refresh token 輪替；舊 refresh token 寬限期後重用 → 整個 family 撤銷', async () => {
  const c = await t.login('psy')
  const oldRt = c.jar.get('rt')
  c.jar.delete('at') // 模擬 access token 過期
  const r1 = await c.get('/api/v1/auth/me')
  assert.equal(r1.status, 200)
  const newRt = c.jar.get('rt')
  assert.ok(newRt && newRt !== oldRt, '應換發新的 refresh token')

  // 把舊 token 的撤銷時間調到寬限期之前，模擬外洩後重用
  const crypto = require('node:crypto')
  const hash = crypto.createHash('sha256').update(String(oldRt)).digest('hex')
  await t.db.RefreshToken.update({ rotatedAt: new Date(Date.now() - 60_000) }, { where: { tokenHash: hash } })
  const attacker = t.anon()
  attacker.jar.set('rt', String(oldRt))
  const r2 = await attacker.get('/api/v1/auth/me')
  assert.equal(r2.status, 401)

  // 正常使用者的新 token 也一併失效
  c.jar.delete('at')
  const r3 = await c.get('/api/v1/auth/me')
  assert.equal(r3.status, 401)
})

test('寬限期內同時使用舊 refresh token 不會被誤判為外洩', async () => {
  const c = await t.login('intern')
  c.jar.delete('at')
  const rt = c.jar.get('rt')
  const [a, b] = await Promise.all([c.get('/api/v1/auth/me'), c.get('/api/v1/auth/me')])
  assert.equal(a.status, 200)
  assert.equal(b.status, 200)
  // 用舊的 rt 再換一次（寬限期內）仍可
  const c2 = t.anon()
  c2.jar.set('rt', String(rt))
  assert.equal((await c2.get('/api/v1/auth/me')).status, 200)
})

test('登出後 refresh token 失效', async () => {
  const c = await t.login('mgr')
  const rt = c.jar.get('rt')
  const r = await c.post('/api/v1/auth/logout')
  assert.equal(r.status, 204)
  const c2 = t.anon()
  c2.jar.set('rt', String(rt))
  assert.equal((await c2.get('/api/v1/auth/me')).status, 401)
})

test('修改密碼：舊登入全部失效，目前裝置可繼續使用；新密碼可登入', async () => {
  const other = await t.login('psy2')
  const c = await t.login('psy2')
  const bad = await c.put('/api/v1/me/password', { password: 'short', confirmPassword: 'short' })
  assert.equal(bad.status, 422)
  const r = await c.put('/api/v1/me/password', { password: 'new-password-1', confirmPassword: 'new-password-1' })
  assert.equal(r.status, 204)
  assert.equal((await c.get('/api/v1/auth/me')).status, 200)
  other.jar.delete('at')
  assert.equal((await other.get('/api/v1/auth/me')).status, 401)
  const again = t.anon()
  assert.equal((await again.post('/api/v1/auth/login', { account: 'psy2', password: 'new-password-1' })).status, 200)
})

test('個人化設定：讀取與修改，色碼驗證', async () => {
  const c = await t.login('mgr')
  assert.equal((await c.patch('/api/v1/me/preferences', { color: 'red', textColor: '#000000' })).status, 422)
  const r = await c.patch('/api/v1/me/preferences', { color: '#123456', textColor: '#000000' })
  assert.equal(r.status, 200)
  assert.equal((await c.get('/api/v1/me/preferences')).body.data.color, '#123456')
})

test('不存在的 API 回 404 problem+json', async () => {
  const c = await t.login('mgr')
  const r = await c.get('/api/v1/nope')
  assert.equal(r.status, 404)
  assert.equal(r.body.title, '找不到資料')
})
