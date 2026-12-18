'use strict'

const { test, before, after, beforeEach, afterEach } = require('node:test')
const assert = require('node:assert/strict')
const { setup } = require('./helpers')

/** @type {Awaited<ReturnType<typeof setup>>} */
let t
/** @type {{ sql: string, options: { replacements?: Record<string, string> } }[]} */
let calls
let realQuery
before(async () => { t = await setup() })
after(async () => { await t.close() })

// SQLite 沒有預存程序：攔截 [dbo].[get...] 呼叫，記錄 SQL 與參數
beforeEach(() => {
  calls = []
  realQuery = t.db.sequelize.query
  t.db.sequelize.query = async function (sql, options) {
    if (typeof sql === 'string' && sql.includes('[dbo].[get')) {
      calls.push({ sql, options })
      return [{ coll_name: '測試學院', countPop: 1 }]
    }
    return realQuery.apply(this, arguments)
  }
})
afterEach(() => { t.db.sequelize.query = realQuery })

test('dept-talk-counts：所有角色可用，參數以 replacements 傳入', async () => {
  const c = await t.login('intern')
  const r = await c.get('/api/v1/reports/dept-talk-counts?from=2025-09-01&to=2026-01-31')
  assert.equal(r.status, 200)
  assert.deepEqual(r.body.data, [{ coll_name: '測試學院', countPop: 1 }])
  assert.equal(r.body.meta.total, 1)
  assert.equal(calls.length, 1)
  assert.match(calls[0].sql, /getDeptTalkCount\] :sdate , :edate/)
  assert.deepEqual(calls[0].options.replacements, { sdate: '2025-09-01', edate: '2026-01-31' })
})

test('日期驗證：格式錯誤、缺少、開始晚於結束 → 422，不呼叫資料庫', async () => {
  const c = await t.login('boss')
  for (const qs of ['', '?from=2025-09-01', '?from=abc&to=2025-01-01', "?from=2025-01-01';--&to=2025-02-01", '?from=2026-02-01&to=2026-01-01']) {
    const r = await c.get('/api/v1/reports/dept-talk-counts' + qs)
    assert.equal(r.status, 422, qs)
  }
  assert.equal(calls.length, 0)
})

test('talk-records / cases / psy-leaves 限 ADMIN', async () => {
  const mgr = await t.login('mgr')
  assert.equal((await mgr.get('/api/v1/reports/talk-records?from=2025-01-01&to=2025-12-31')).status, 403)
  assert.equal((await mgr.get('/api/v1/reports/cases?from=2025-01-01&to=2025-12-31')).status, 403)
  assert.equal((await mgr.get('/api/v1/reports/psy-leaves?semester=1141')).status, 403)
  assert.equal(calls.length, 0)

  const boss = await t.login('boss')
  assert.equal((await boss.get('/api/v1/reports/talk-records?from=2025-01-01&to=2025-12-31')).status, 200)
  assert.match(calls[0].sql, /getTalkAllRecord/)
  assert.equal((await boss.get('/api/v1/reports/cases?from=2025-01-01&to=2025-12-31')).status, 200)
  assert.match(calls[1].sql, /getCaseAllRecord/)
  assert.equal((await boss.get('/api/v1/reports/psy-leaves?semester=1141')).status, 200)
  assert.deepEqual(calls[2].options.replacements, { smtr: '1141' })
  assert.equal((await boss.get('/api/v1/reports/psy-leaves?semester=11413')).status, 422)
  assert.equal((await boss.get('/api/v1/reports/psy-leaves')).status, 422)
})

test('報表頁面權限與 render', async () => {
  const mgr = await t.login('mgr')
  const dept = await mgr.get('/report/DeptRecord', { xhr: false })
  assert.equal(dept.status, 200)
  assert.match(String(dept.body), /\/reports\/dept-talk-counts/)
  for (const page of ['TalkAllRecord', 'CaseAllRecord', 'PsyLeaveRecord']) {
    assert.equal((await mgr.get('/report/' + page, { xhr: false })).status, 403, page)
  }
  const boss = await t.login('boss')
  for (const page of ['TalkAllRecord', 'CaseAllRecord', 'PsyLeaveRecord']) {
    assert.equal((await boss.get('/report/' + page, { xhr: false })).status, 200, page)
  }
  const psy = await boss.get('/report/PsyLeaveRecord', { xhr: false })
  const year = new Date().getFullYear() - 1911
  const first = String(psy.body).match(/<option value="(\d+)">/)
  assert.equal(first[1], `${year}2`)
  assert.match(String(psy.body), /name="semester"/)
})
