'use strict'

const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { setup } = require('./helpers')

/** @type {Awaited<ReturnType<typeof setup>>} */
let t
before(async () => { t = await setup() })
after(async () => { await t.close() })

test('/auth/me 回傳角色的資料範圍與權限', async () => {
  const boss = await t.login('boss')
  const me = (await boss.get('/api/v1/auth/me')).body.data
  assert.equal(me.dataScope, 'all')
  assert.ok(me.permissions.includes('user.manage'))
  const psy = await t.login('psy')
  const pme = (await psy.get('/api/v1/auth/me')).body.data
  assert.equal(pme.dataScope, 'assigned')
  assert.deepEqual(pme.permissions, ['case.close'])
})

test('沒有 user.manage 不能進角色管理', async () => {
  const mgr = await t.login('mgr')
  assert.equal((await mgr.get('/api/v1/roles')).status, 403)
  assert.equal((await mgr.post('/api/v1/roles', { titleName: 'X', dataScope: 'all', permissions: [] })).status, 403)
})

test('清單、權限項目、帳號數', async () => {
  const c = await t.login('boss')
  const meta = (await c.get('/api/v1/roles/meta')).body.data
  assert.ok(meta.permissions.some(p => p.key === 'case.create'))
  assert.deepEqual(meta.dataScopes.map(s => s.key), ['all', 'managed', 'assigned'])
  const list = (await c.get('/api/v1/roles')).body.data
  assert.deepEqual(list.map(r => r.id), [1, 2, 3, 4])
  // 系統帳號（id 1）不列入
  assert.equal(list.find(r => r.id === 1).userCount, 1)
  assert.equal(list.find(r => r.id === 3).userCount, 2)
})

test('新增角色、驗證、重複名稱 409；指派後權限立即生效', async () => {
  const c = await t.login('boss')
  assert.equal((await c.post('/api/v1/roles', { titleName: 'X', dataScope: 'everything', permissions: [] })).status, 422)
  assert.equal((await c.post('/api/v1/roles', { titleName: 'X', dataScope: 'all', permissions: ['nope'] })).status, 422)
  assert.equal((await c.post('/api/v1/roles', { titleName: '個管員', dataScope: 'all', permissions: [] })).status, 409)

  const r = await c.post('/api/v1/roles', { titleName: '空間管理員', description: '只管空間', dataScope: 'assigned', permissions: ['room.manage', 'room.manage'] })
  assert.equal(r.status, 201)
  const roleId = r.body.data.id
  assert.deepEqual(r.body.data.permissions, ['room.manage'])

  const intern = await t.login('intern')
  assert.equal((await intern.post('/api/v1/rooms', { title: '新空間', eventColor: '#123456' })).status, 403)
  // 改派角色（會撤銷登入）後重新登入即可新增空間
  assert.equal((await c.patch('/api/v1/users/5', { userauthId: roleId })).status, 200)
  const intern2 = await t.login('intern')
  assert.equal((await intern2.post('/api/v1/rooms', { title: '新空間', eventColor: '#123456' })).status, 201)

  // 修改角色權限：不必重新登入就生效
  assert.equal((await c.patch(`/api/v1/roles/${roleId}`, { permissions: [] })).status, 200)
  assert.equal((await intern2.post('/api/v1/rooms', { title: '新空間二', eventColor: '#123456' })).status, 403)

  // 仍有帳號使用 → 不可刪
  assert.equal((await c.del(`/api/v1/roles/${roleId}`)).status, 409)
  assert.equal((await c.patch('/api/v1/users/5', { userauthId: 4 })).status, 200)
  assert.equal((await c.del(`/api/v1/roles/${roleId}`)).status, 204)
  assert.equal((await c.get(`/api/v1/roles/${roleId}`)).status, 404)
})

test('資料範圍改變時可見個案跟著改變', async () => {
  const c = await t.login('boss')
  const mgr = await t.login('mgr')
  await t.db.CaseRecord.create({ memberUid: 'S900', memberName: '甲', caseManage: 'boss', caseAssign: 'psy', caseCreator: 'boss', isClose: false })
  const before = (await mgr.get('/api/v1/cases?status=all')).body.meta.total
  assert.equal((await c.patch('/api/v1/roles/2', { dataScope: 'all' })).status, 200)
  const afterAll = (await mgr.get('/api/v1/cases?status=all')).body.meta.total
  assert.ok(afterAll > before)
  assert.equal((await c.patch('/api/v1/roles/2', { dataScope: 'managed' })).status, 200)
})

test('不可把自己鎖在外面', async () => {
  const c = await t.login('boss')
  assert.equal((await c.patch('/api/v1/roles/1', { permissions: ['case.create'] })).status, 403)
  assert.equal((await c.del('/api/v1/roles/1')).status, 403)
  assert.equal((await c.patch('/api/v1/users/2', { userauthId: 3 })).status, 403)
  // 名稱與說明可以改
  const r = await c.patch('/api/v1/roles/1', { titleName: '系統管理者', description: '全部權限' })
  assert.equal(r.status, 200)
  assert.equal(r.body.data.titleName, '系統管理者')
})
