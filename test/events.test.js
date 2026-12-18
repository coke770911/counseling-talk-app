'use strict'

const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { setup } = require('./helpers')

/** @type {Awaited<ReturnType<typeof setup>>} */
let t
let caseId
before(async () => {
  t = await setup()
  const c = await t.db.CaseRecord.create({
    memberUid: 'S001', memberName: '王同學', memberSex: '男', memberDept: '資工', memberGrade: '1', memberClass: 'A',
    memberIdentity: 1, memberSource: 1, caseCreator: 'mgr', caseManage: 'mgr', caseAssign: null, isClose: false
  })
  caseId = c.id
})
after(async () => { await t.close() })

const RANGE = '?start=2026-12-01T00:00:00%2B08:00&end=2027-03-01T00:00:00%2B08:00'

test('新增：201 + Location；每週重複產生多筆；同一交易更新個案指派；標題加上心理師姓名', async () => {
  const c = await t.login('mgr')
  const r = await c.post('/api/v1/events', {
    title: '晤談', content: '備註', start: '2026-12-21T10:00:00+08:00', end: '2026-12-21T11:00:00+08:00',
    allDay: 'false', caserecordId: String(caseId), caseAssign: 'psy', roomId: '1', weekrepeat: '2'
  })
  assert.equal(r.status, 201)
  assert.equal(r.body.data.length, 3)
  assert.equal(r.headers.get('location'), `/api/v1/events/${r.body.data[0].id}`)
  assert.equal(r.body.data[0].title, '心理師&晤談')
  assert.equal(r.body.data[0].resourceId, 1)
  const starts = r.body.data.map(e => new Date(e.start).getTime())
  assert.equal(starts[1] - starts[0], 7 * 24 * 3600 * 1000)
  const cr = await t.db.CaseRecord.findByPk(caseId)
  assert.equal(cr.caseAssign, 'psy')
})

test('新增驗證：標題必填、weekrepeat 上限 52、結束早於開始、空間停用、個案不存在 → 422', async () => {
  const c = await t.login('mgr')
  const base = { title: 'x', start: '2026-12-22T10:00:00+08:00', end: '2026-12-22T11:00:00+08:00' }
  assert.equal((await c.post('/api/v1/events', { ...base, title: '' })).status, 422)
  const big = await c.post('/api/v1/events', { ...base, weekrepeat: 53 })
  assert.equal(big.status, 422)
  assert.ok(big.body.errors.weekrepeat)
  assert.equal((await c.post('/api/v1/events', { ...base, end: '2026-12-22T09:00:00+08:00' })).status, 422)
  assert.equal((await c.post('/api/v1/events', { ...base, roomId: 2 })).status, 422)
  assert.equal((await c.post('/api/v1/events', { ...base, caserecordId: 9999 })).status, 422)
  assert.equal((await c.post('/api/v1/events', { ...base, start: 'not-a-date' })).status, 422)
})

test('交易：個案更新後若後續失敗，整筆回滾（不會只改到個案指派）', async () => {
  const c = await t.login('mgr')
  const before = (await t.db.Calendar.count())
  // 指派給 psy2 但空間停用 → 422，個案 caseAssign 應維持 psy
  const r = await c.post('/api/v1/events', {
    title: 'x', start: '2026-12-23T10:00:00+08:00', caserecordId: caseId, caseAssign: 'psy2', roomId: 2
  })
  assert.equal(r.status, 422)
  assert.equal((await t.db.CaseRecord.findByPk(caseId)).caseAssign, 'psy')
  assert.equal(await t.db.Calendar.count(), before)
})

test('清單：start / end 必填；回傳 FullCalendar 欄位與心理師顏色；editable 依權限', async () => {
  const intern = await t.login('intern')
  assert.equal((await intern.get('/api/v1/events')).status, 422)
  const r = await intern.get('/api/v1/events' + RANGE)
  assert.equal(r.status, 200)
  assert.ok(r.body.data.length >= 3)
  const e = r.body.data[0]
  for (const k of ['id', 'title', 'start', 'end', 'allDay', 'resourceId', 'color', 'textColor', 'caserecordId', 'caseAssign', 'editable']) {
    assert.ok(k in e, `缺少欄位 ${k}`)
  }
  assert.equal(e.color, '#198754')
  assert.equal(e.editable, false)
  assert.equal(r.body.meta.total, r.body.data.length)
  const psy = await t.login('psy')
  const r2 = await psy.get('/api/v1/events' + RANGE)
  assert.equal(r2.body.data[0].editable, true)
})

test('PATCH 拖拉：只改時間／空間；"null" 字串轉成 null；無權限 403；不存在 404；id 錯誤 422', async () => {
  const mgr = await t.login('mgr')
  const list = await mgr.get('/api/v1/events' + RANGE)
  const id = list.body.data[0].id

  const psy = await t.login('psy') // 被指派者可移動
  const r = await psy.patch(`/api/v1/events/${id}`, { start: '2026-12-21T13:00:00+08:00', end: 'null', allDay: true, resourceId: 'null' })
  assert.equal(r.status, 200)
  assert.equal(r.body.data.end, null)
  assert.equal(r.body.data.resourceId, null)
  assert.equal(r.body.data.allDay, true)
  assert.equal(r.body.data.title, '心理師&晤談')
  assert.equal((await t.db.Calendar.findByPk(id)).editor, 'psy')

  const intern = await t.login('intern') // 非建立者、非被指派者
  assert.equal((await intern.patch(`/api/v1/events/${id}`, { allDay: false })).status, 403)
  assert.equal((await intern.del(`/api/v1/events/${id}`)).status, 403)
  assert.equal((await psy.patch('/api/v1/events/99999', { allDay: false })).status, 404)
  assert.equal((await psy.patch('/api/v1/events/abc', { allDay: false })).status, 422)
})

test('GET 單筆與 DELETE：204，刪除後 404', async () => {
  const intern = await t.login('intern')
  const own = await intern.post('/api/v1/events', { title: '自己的', start: '2026-12-24T10:00:00+08:00', end: '2026-12-24T11:00:00+08:00' })
  assert.equal(own.status, 201)
  const id = own.body.data[0].id
  assert.equal(own.body.data[0].editable, true)
  assert.equal((await intern.get(`/api/v1/events/${id}`)).body.data.title, '自己的')
  assert.equal((await intern.del(`/api/v1/events/${id}`)).status, 204)
  assert.equal((await intern.get(`/api/v1/events/${id}`)).status, 404)
  assert.equal((await intern.del(`/api/v1/events/${id}`)).status, 404)
})

test('頁面：行事曆主畫面、新增 modal（GET）、事件資訊 modal 能 render；刪除按鈕依權限', async () => {
  const mgr = await t.login('mgr')
  const view = await mgr.get('/calendar/view', { xhr: false })
  assert.equal(view.status, 200)
  assert.match(String(view.body), /api\.get\('\/events'/)

  const det = await mgr.get('/calendar/detailed?start=2026-12-21T02:00:00.000Z&end=2026-12-21T03:00:00.000Z&allDay=false&resourceId=1')
  assert.equal(det.status, 200)
  assert.match(String(det.body), /王同學/)
  assert.match(String(det.body), /諮商室一/)
  assert.doesNotMatch(String(det.body), /諮商室二/)
  assert.equal((await mgr.get('/calendar/detailed?start=x&end=y')).status, 422)

  const list = await mgr.get('/api/v1/events' + RANGE)
  const id = list.body.data[0].id
  const psy = await t.login('psy')
  const info = await psy.get(`/calendar/info/${id}`)
  assert.equal(info.status, 200)
  assert.match(String(info.body), /id="btn_del_event"/)
  assert.match(String(info.body), /id="btn_add_record"/)
  assert.match(String(info.body), /\/talk\/view\?/)
  const intern = await t.login('intern')
  const info2 = await intern.get(`/calendar/info/${id}`)
  assert.doesNotMatch(String(info2.body), /id="btn_del_event"/)
  assert.equal((await intern.get('/calendar/info/99999')).status, 404)
})
