'use strict'

const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { setup } = require('./helpers')
const { peekAnswerForTest } = require('../lib/captcha')

/** @type {Awaited<ReturnType<typeof setup>>} */
let t
before(async () => { t = await setup() })
after(async () => { await t.close() })

test('登入成功：設定 at / rt cookie（httpOnly、SameSite=Strict）並回傳使用者', async () => {
  const c = t.anon()
  const r = await c.loginWithCaptcha('mgr', 'pw-mgr')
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
  const a = await c.loginWithCaptcha('nobody', 'x')
  const t1 = Date.now()
  const b = await c.loginWithCaptcha('mgr', 'wrong')
  const t2 = Date.now()
  assert.equal(a.status, 401)
  assert.equal(b.status, 401)
  assert.equal(a.body.detail, b.body.detail)
  assert.equal(a.headers.get('content-type'), 'application/problem+json; charset=utf-8')
  assert.ok(t1 - t0 >= 790 && t2 - t1 >= 790)
})

test('校內驗證 API 通過時只比對帳號（不需本機密碼）', async () => {
  const c = t.anon()
  const r = await c.loginWithCaptcha('psy', 'ad-password')
  assert.equal(r.status, 200)
  assert.equal(r.body.data.account, 'psy')
})

test('驗證服務故障且本機密碼不符 → 503，不當成密碼錯誤', async () => {
  const saved = process.env.AUTH_API_URL
  process.env.AUTH_API_URL = 'http://127.0.0.1:9/down'
  try {
    const c = t.anon()
    const r = await c.loginWithCaptcha('mgr', 'wrong')
    assert.equal(r.status, 503)
    // 本機密碼正確時仍可登入
    assert.equal((await c.loginWithCaptcha('mgr', 'pw-mgr')).status, 200)
  } finally {
    process.env.AUTH_API_URL = saved
  }
})

test('未登入呼叫 API 回 401 problem+json；舊版頁面網址 301 轉到新版；不存在的 API 404', async () => {
  const c = t.anon()
  const r = await c.get('/api/v1/rooms')
  assert.equal(r.status, 401)
  assert.equal(r.body.status, 401)
  const page = await c.get('/calendar/view', { xhr: false })
  assert.equal(page.status, 301)
  assert.equal(page.headers.get('location'), '/calendar')
  assert.equal((await c.get('/api/nope', { xhr: false })).status, 404)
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
  assert.equal((await again.loginWithCaptcha('psy2', 'new-password-1')).status, 200)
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

test('驗證碼：圖片為 SVG 且不含文字元素；錯誤回 400 並標示 captchaCode 欄位', async () => {
  const c = t.anon()
  const cap = await c.get('/api/v1/auth/captcha')
  assert.equal(cap.status, 200)
  assert.equal(cap.headers.get('cache-control'), 'no-store')
  const svg = Buffer.from(cap.body.data.image.split(',')[1], 'base64').toString()
  assert.match(svg, /^<svg/)
  assert.doesNotMatch(svg, /<text/i)
  const answer = peekAnswerForTest(cap.body.data.id)
  assert.match(answer, /^\d{4}$/)
  const wrong = answer === '0000' ? '1111' : '0000'
  // 帳密正確但驗證碼錯誤 → 400（先驗驗證碼）
  const r = await c.post('/api/v1/auth/login', { account: 'mgr', password: 'pw-mgr', captchaId: cap.body.data.id, captchaCode: wrong })
  assert.equal(r.status, 400)
  assert.equal(typeof r.body.errors.captchaCode, 'string')
})

test('驗證碼一次性：答錯即作廢，同一個 id 再用正確答案也失敗；沒帶驗證碼回 400', async () => {
  const c = t.anon()
  const cap = await c.get('/api/v1/auth/captcha')
  const id = cap.body.data.id
  const answer = peekAnswerForTest(id)
  const wrong = answer === '0000' ? '1111' : '0000'
  assert.equal((await c.post('/api/v1/auth/login', { account: 'mgr', password: 'pw-mgr', captchaId: id, captchaCode: wrong })).status, 400)
  assert.equal(peekAnswerForTest(id), undefined)
  assert.equal((await c.post('/api/v1/auth/login', { account: 'mgr', password: 'pw-mgr', captchaId: id, captchaCode: answer })).status, 400)
  assert.equal((await c.post('/api/v1/auth/login', { account: 'mgr', password: 'pw-mgr' })).status, 400)
  // 用過的正確驗證碼也不能重用
  const cap2 = await c.get('/api/v1/auth/captcha')
  const ans2 = peekAnswerForTest(cap2.body.data.id)
  assert.equal((await c.post('/api/v1/auth/login', { account: 'mgr', password: 'pw-mgr', captchaId: cap2.body.data.id, captchaCode: ans2 })).status, 200)
  assert.equal((await c.post('/api/v1/auth/login', { account: 'mgr', password: 'pw-mgr', captchaId: cap2.body.data.id, captchaCode: ans2 })).status, 400)
})