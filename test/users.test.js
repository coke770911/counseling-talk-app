'use strict'

const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { setup } = require('./helpers')

/** @type {Awaited<ReturnType<typeof setup>>} */
let t
before(async () => { t = await setup() })
after(async () => { await t.close() })

test('非 ADMIN 不能使用任何使用者管理 API（權限提升漏洞）', async () => {
  for (const account of ['mgr', 'psy', 'intern']) {
    const c = await t.login(account)
    assert.equal((await c.get('/api/v1/users')).status, 403)
    assert.equal((await c.get('/api/v1/users/roles')).status, 403)
    assert.equal((await c.post('/api/v1/users', { account: 'x1', username: 'x', userauthId: 1 })).status, 403)
    // 嘗試把自己升級成管理者
    assert.equal((await c.patch('/api/v1/users/3', { userauthId: 1 })).status, 403)
  }
  const mgr = await t.db.UserData.findByPk(3)
  assert.equal(mgr.userauthId, 2)
})

test('清單排除系統帳號、不含密碼；角色清單', async () => {
  const c = await t.login('boss')
  const r = await c.get('/api/v1/users')
  assert.equal(r.status, 200)
  assert.ok(!r.body.data.some(u => u.id === 1))
  assert.ok(r.body.data.every(u => !('password' in u)))
  assert.equal(r.body.data[0].UserAuth.titleName, '總個管員')
  assert.equal((await c.get('/api/v1/users/1')).status, 404)
  const roles = await c.get('/api/v1/users/roles')
  assert.deepEqual(roles.body.data.map(x => x.id), [4, 3, 2, 1])
})

test('新增使用者：201 + Location、帳號重複 409、角色不存在 422、密碼選填', async () => {
  const c = await t.login('boss')
  const r = await c.post('/api/v1/users', { account: 'newbie', username: '新人', userauthId: '3' })
  assert.equal(r.status, 201)
  assert.equal(r.headers.get('location'), `/api/v1/users/${r.body.data.id}`)
  assert.equal(r.body.data.userauthId, 3)
  assert.equal((await c.post('/api/v1/users', { account: 'newbie', username: '重複', userauthId: 3 })).status, 409)
  assert.equal((await c.post('/api/v1/users', { account: 'n2', username: 'x', userauthId: 99 })).status, 422)
  assert.equal((await c.post('/api/v1/users', { account: 'n3', username: 'x', userauthId: 3, password: 'short' })).status, 422)
  // 有本機密碼的可登入
  const r2 = await c.post('/api/v1/users', { account: 'local1', username: '本機', userauthId: 3, password: 'local-pass-1' })
  assert.equal(r2.status, 201)
  assert.equal((await t.anon().post('/api/v1/auth/login', { account: 'local1', password: 'local-pass-1' })).status, 200)
})

test('不可修改系統帳號；不可停用自己或移除自己的管理權限', async () => {
  const c = await t.login('boss')
  assert.equal((await c.patch('/api/v1/users/1', { username: 'x' })).status, 403)
  assert.equal((await c.patch('/api/v1/users/2', { isDisabled: true })).status, 403)
  assert.equal((await c.patch('/api/v1/users/2', { userauthId: 2 })).status, 403)
  // 改自己的名稱可以
  const r = await c.patch('/api/v1/users/2', { username: '總管理A' })
  assert.equal(r.status, 200)
  assert.equal(r.body.data.username, '總管理A')
  assert.equal((await c.patch('/api/v1/users/999', { username: 'x' })).status, 404)
})

test('改角色後，該使用者既有的 refresh token 失效；只改顏色不影響登入', async () => {
  const admin = await t.login('boss')
  const victim = await t.login('intern')

  // 只改顏色：不撤銷
  assert.equal((await admin.patch('/api/v1/users/5', { color: '#111111' })).status, 200)
  victim.jar.delete('at')
  assert.equal((await victim.get('/api/v1/auth/me')).status, 200)

  // 改角色：撤銷
  const r = await admin.patch('/api/v1/users/5', { userauthId: 3 })
  assert.equal(r.status, 200)
  assert.equal(r.body.data.userauthId, 3)
  victim.jar.delete('at')
  assert.equal((await victim.get('/api/v1/auth/me')).status, 401)
  const u = await t.db.UserData.findByPk(5)
  assert.equal(u.tokenVersion, 1)
})

test('停用帳號與改密碼也會撤銷登入；停用後無法登入', async () => {
  const admin = await t.login('boss')
  const victim = await t.login('psy2')
  assert.equal((await admin.patch('/api/v1/users/6', { password: 'reset-pass-1' })).status, 200)
  victim.jar.delete('at')
  assert.equal((await victim.get('/api/v1/auth/me')).status, 401)
  assert.equal((await t.anon().post('/api/v1/auth/login', { account: 'psy2', password: 'reset-pass-1' })).status, 200)

  assert.equal((await admin.patch('/api/v1/users/6', { isDisabled: true })).status, 200)
  assert.equal((await t.anon().post('/api/v1/auth/login', { account: 'psy2', password: 'reset-pass-1' })).status, 401)
})

test('頁面：權限設定限 ADMIN；個人設定 modal 所有人可載入', async () => {
  const admin = await t.login('boss')
  const view = await admin.get('/users/view', { xhr: false })
  assert.equal(view.status, 200)
  assert.match(String(view.body), /tabulatorApi\('\/users'\)/)
  assert.match(String(view.body), /btn_download/)
  const detailed = await admin.get('/users/detailed/3')
  assert.equal(detailed.status, 200)
  assert.match(String(detailed.body), /value="mgr"/)
  assert.match(String(detailed.body), /<option value="2" selected/)
  assert.equal((await admin.get('/users/detailed/0')).status, 200)

  const psy = await t.login('psy')
  assert.equal((await psy.get('/users/view', { xhr: false })).status, 403)
  assert.equal((await psy.get('/users/detailed/3')).status, 403)
  const pwd = await psy.get('/users/pwd')
  assert.equal(pwd.status, 200)
  assert.match(String(pwd.body), /api\.put\('\/me\/password'/)
  assert.match(String(pwd.body), /name="confirmPassword"/)
  const style = await psy.get('/users/style')
  assert.equal(style.status, 200)
  assert.match(String(style.body), /api\.patch\('\/me\/preferences'/)
  assert.match(String(style.body), /value="#198754"/)
})
