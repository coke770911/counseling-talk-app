'use strict'

const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { setup } = require('./helpers')

/** @type {Awaited<ReturnType<typeof setup>>} */
let t
before(async () => { t = await setup() })
after(async () => { await t.close() })

test('一般使用者只看到啟用中的空間，不能看全部也不能新增', async () => {
  const c = await t.login('psy')
  const r = await c.get('/api/v1/rooms')
  assert.equal(r.status, 200)
  assert.deepEqual(r.body.data.map(x => x.id), [1])
  assert.equal(r.body.meta.total, 1)
  assert.equal((await c.get('/api/v1/rooms?includeDisabled=true')).status, 403)
  assert.equal((await c.post('/api/v1/rooms', { title: 'X', eventColor: '#000000' })).status, 403)
})

test('管理者 CRUD：201 + Location、PATCH 只改給的欄位、重複名稱 409、DELETE 204', async () => {
  const c = await t.login('boss')
  const all = await c.get('/api/v1/rooms?includeDisabled=true')
  assert.equal(all.body.data.length, 2)

  const created = await c.post('/api/v1/rooms', { title: '團諮室', eventColor: '#00ff00' })
  assert.equal(created.status, 201)
  const id = created.body.data.id
  assert.equal(created.headers.get('location'), `/api/v1/rooms/${id}`)
  assert.equal(created.body.data.isDisabled, false)

  assert.equal((await c.post('/api/v1/rooms', { title: '團諮室', eventColor: '#00ff00' })).status, 409)
  assert.equal((await c.post('/api/v1/rooms', { title: '', eventColor: 'x' })).status, 422)

  // 先停用，再只改名稱：停用狀態不可被預設值蓋掉
  await c.patch(`/api/v1/rooms/${id}`, { isDisabled: true })
  const renamed = await c.patch(`/api/v1/rooms/${id}`, { title: '團體諮商室' })
  assert.equal(renamed.status, 200)
  assert.equal(renamed.body.data.title, '團體諮商室')
  assert.equal(renamed.body.data.isDisabled, true)

  assert.equal((await c.del(`/api/v1/rooms/${id}`)).status, 204)
  assert.equal((await c.get(`/api/v1/rooms/${id}`)).status, 404)
  assert.equal((await c.del(`/api/v1/rooms/${id}`)).status, 404)
  assert.equal((await c.get('/api/v1/rooms/abc')).status, 422)
})

test('空間設定頁面：管理者可進入，其他角色 403', async () => {
  const admin = await t.login('boss')
  const page = await admin.get('/room/view', { xhr: false })
  assert.equal(page.status, 200)
  assert.match(String(page.body), /tabulatorApi\('\/rooms'/)
  const partial = await admin.get('/room/detailed/1')
  assert.equal(partial.status, 200)
  assert.match(String(partial.body), /諮商室一/)
  const psy = await t.login('psy')
  assert.equal((await psy.get('/room/view', { xhr: false })).status, 403)
})
