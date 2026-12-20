'use strict'

const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { setup } = require('./helpers')
const { purgeOldAuditLogs } = require('../lib/jobs/notifications')

/** @type {Awaited<ReturnType<typeof setup>>} */
let t
/** 測試資料的個案編號 */
let caseId = 0
before(async () => {
  t = await setup()
  await t.db.Member.create({ uid: 'A001', name: '測試生', dept: '資工', creator: 'mgr', editor: 'mgr' })
  const c = await t.db.CaseRecord.create({ memberUid: 'A001', memberName: '測試生', memberIdentity: 1, memberSource: 1, caseCreator: 'mgr', caseManage: 'mgr', caseAssign: 'psy', isClose: false })
  caseId = c.id
  await t.db.TalkRecord.create({ caseId, keyinUser: 'psy', keyinDate: new Date(), refProcessesId: 1, refLevelId: 1, refTheme: '11', talkContent: '內容', processPlan: '' })
})
after(async () => { await t.close() })

/**
 * 最新一筆符合條件的操作紀錄
 * @param {Record<string, unknown>} where
 */
async function latest (where) {
  return t.db.AuditLog.findOne({ where, order: [['id', 'DESC']] })
}

test('登入成功、失敗、登出都有紀錄（失敗不記密碼）', async () => {
  const c = t.anon()
  const bad = await c.loginWithCaptcha('boss', 'wrong-secret')
  assert.equal(bad.status, 401)
  const failed = await latest({ action: 'login.failed' })
  assert.equal(failed.account, 'boss')
  assert.equal(failed.userId, null)
  assert.ok(!JSON.stringify(failed.get({ plain: true })).includes('wrong-secret'))

  const boss = await t.login('boss')
  const ok = await latest({ action: 'login' })
  assert.equal(ok.account, 'boss')
  assert.ok(ok.ip !== null)

  assert.equal((await boss.post('/api/v1/auth/logout')).status, 204)
  assert.equal((await latest({ action: 'logout' })).account, 'boss')
})

test('修改只記欄位名稱，不存資料內容', async () => {
  const mgr = await t.login('mgr')
  const r = await mgr.patch('/api/v1/members/A001', { mobile: '0912-345-678', dept: '資工' })
  assert.equal(r.status, 200)
  const log = await latest({ resource: 'member', action: 'update' })
  assert.equal(log.resourceId, 'A001')
  // 系所沒變不列入；行動電話只記名稱
  assert.equal(log.summary, '修改：行動電話')
  assert.ok(!log.summary.includes('0912'))

  const boss = await t.login('boss')
  assert.equal((await boss.patch(`/api/v1/cases/${caseId}`, { caseAssign: 'psy2' })).status, 200)
  assert.equal((await latest({ resource: 'case', action: 'update' })).summary, '修改：心理師')
})

test('查看晤談紀錄、刪除、角色權限異動都有紀錄', async () => {
  const boss = await t.login('boss')
  const list = (await boss.get('/api/v1/talk-records')).body.data
  const talkId = list[0].id
  assert.equal((await boss.get(`/api/v1/talk-records/${talkId}`)).status, 200)
  const viewed = await latest({ resource: 'talk', action: 'view' })
  assert.equal(viewed.resourceId, String(talkId))
  assert.equal(viewed.account, 'boss')

  const role = (await boss.post('/api/v1/roles', { titleName: '稽核', dataScope: 'assigned', permissions: [] })).body.data
  assert.equal((await boss.patch(`/api/v1/roles/${role.id}`, { permissions: ['audit.view'] })).status, 200)
  assert.match((await latest({ resource: 'role', action: 'update' })).summary, /新增權限：查看操作紀錄/)
  assert.equal((await boss.del(`/api/v1/roles/${role.id}`)).status, 204)
  assert.equal((await latest({ resource: 'role', action: 'delete' })).summary, '稽核')
})

test('查詢需要「查看操作紀錄」權限；可依條件篩選；匯出回報', async () => {
  const mgr = await t.login('mgr')
  assert.equal((await mgr.get('/api/v1/audit-logs')).status, 403)

  const boss = await t.login('boss')
  const meta = (await boss.get('/api/v1/audit-logs/meta')).body.data
  assert.equal(meta.actions['login.failed'], '登入失敗')

  const r = await boss.get('/api/v1/audit-logs?action=login.failed&page=1&pageSize=10')
  assert.equal(r.status, 200)
  assert.ok(r.body.data.length >= 1)
  assert.ok(r.body.data.every(x => x.action === 'login.failed'))
  assert.equal(typeof r.body.meta.total, 'number')
  assert.equal((await boss.get('/api/v1/audit-logs?action=hack')).status, 422)

  // 匯出：任何登入者都可回報，但只接受報表、行事曆、使用者清單
  assert.equal((await mgr.post('/api/v1/audit-logs/exports', { resource: 'report', summary: '晤談紀錄資料.xlsx，3 筆' })).status, 204)
  const exp = await latest({ action: 'export' })
  assert.equal(exp.account, 'mgr')
  assert.equal(exp.resource, 'report')
  assert.equal((await mgr.post('/api/v1/audit-logs/exports', { resource: 'case', summary: 'x' })).status, 422)
})

test('清除 3 年前的操作紀錄', async () => {
  const old = await t.db.AuditLog.create({ action: 'login', resource: 'auth', account: 'old' })
  await t.db.sequelize.query('UPDATE AuditLogs SET createdAt = :d WHERE id = :id', {
    replacements: { d: new Date(Date.now() - 3 * 366 * 86_400_000), id: old.id }
  })
  const purged = await purgeOldAuditLogs()
  assert.equal(purged, 1)
  assert.equal(await t.db.AuditLog.findByPk(old.id), null)
})
