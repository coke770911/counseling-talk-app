'use strict'

const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { setup } = require('./helpers')

/** @type {Awaited<ReturnType<typeof setup>>} */
let t
/** 測試用個案 id */
const C = { open1: 0, open2: 0, closed: 0, deleted: 0 }
/** 預先建立的紀錄 id */
const R = { closedByPsy: 0, deletedByPsy: 0 }

before(async () => {
  t = await setup()
  const { db } = t
  await db.Member.create({ uid: 'S001', name: '王小明', sex: '男', dept: '資工', grade: '1', class: 'A', creator: 'mgr', editor: 'mgr' })
  const base = { memberSex: '男', memberDept: '資工', memberGrade: '1', memberClass: 'A', memberIdentity: 1, memberSource: 1, caseCreator: 'mgr' }
  C.open1 = (await db.CaseRecord.create({ ...base, memberUid: 'S001', memberName: '王小明', caseManage: 'mgr', caseAssign: 'psy', isClose: false })).id
  C.open2 = (await db.CaseRecord.create({ ...base, memberUid: 'S002', memberName: '李小華', caseManage: 'boss', caseAssign: 'psy2', isClose: false })).id
  C.closed = (await db.CaseRecord.create({ ...base, memberUid: 'S003', memberName: '陳小美', caseManage: 'mgr', caseAssign: 'psy', isClose: true })).id
  const del = await db.CaseRecord.create({ ...base, memberUid: 'S004', memberName: '林刪除', caseManage: 'mgr', caseAssign: 'psy', isClose: false })
  C.deleted = del.id
  const rec = { keyinUser: 'psy', refProcessesId: 1, refLevelId: 1, refTheme: '11', talkContent: '內容', processPlan: '計畫' }
  R.closedByPsy = (await db.TalkRecord.create({ ...rec, caseId: C.closed, keyinDate: new Date('2026-01-05T10:00:00') })).id
  R.deletedByPsy = (await db.TalkRecord.create({ ...rec, caseId: C.deleted, keyinDate: new Date('2026-01-06T10:00:00') })).id
  await del.destroy()
})
after(async () => { await t.close() })

const body = (over = {}) => ({
  keyinDate: '2026-02-01T14:00',
  refProcessesId: 1,
  refLevelId: 2,
  themes: [11, 21],
  talkContent: '第一次晤談',
  processPlan: '持續追蹤',
  ...over
})

/** 由各測試共用的新增紀錄 id */
const created = { psyOnOpen1: 0, psy2OnOpen2: 0 }

test('新增：201 + Location，keyinUser 取登入者，主題存成逗號字串', async () => {
  const psy = await t.login('psy')
  const r = await psy.post(`/api/v1/cases/${C.open1}/talk-records`, body({ keyinUser: 'boss' }))
  assert.equal(r.status, 201)
  assert.equal(r.headers.get('location'), `/api/v1/talk-records/${r.body.data.id}`)
  assert.equal(r.body.data.keyinUser, 'psy')
  assert.equal(r.body.data.refTheme, '11,21')
  created.psyOnOpen1 = r.body.data.id

  const psy2 = await t.login('psy2')
  const r2 = await psy2.post(`/api/v1/cases/${C.open2}/talk-records`, body({ themes: '31' }))
  assert.equal(r2.status, 201)
  assert.equal(r2.body.data.refTheme, '31')
  created.psy2OnOpen2 = r2.body.data.id
})

test('新增：重複 409、已結案 409、個案不存在 404、非該個案人員 403、驗證失敗 422', async () => {
  const psy = await t.login('psy')
  assert.equal((await psy.post(`/api/v1/cases/${C.open1}/talk-records`, body())).status, 409)
  assert.equal((await psy.post(`/api/v1/cases/${C.closed}/talk-records`, body())).status, 409)
  assert.equal((await psy.post('/api/v1/cases/99999/talk-records', body())).status, 404)
  assert.equal((await psy.post(`/api/v1/cases/${C.deleted}/talk-records`, body())).status, 404)
  const intern = await t.login('intern')
  assert.equal((await intern.post(`/api/v1/cases/${C.open1}/talk-records`, body({ keyinDate: '2026-02-02T10:00' }))).status, 403)

  const noTheme = await psy.post(`/api/v1/cases/${C.open1}/talk-records`, body({ themes: undefined, keyinDate: '2026-02-03T10:00' }))
  assert.equal(noTheme.status, 422)
  assert.equal(noTheme.body.errors.themes, '至少選擇一個主題')
  const badRef = await psy.post(`/api/v1/cases/${C.open1}/talk-records`, body({ refLevelId: 999, keyinDate: '2026-02-03T10:00' }))
  assert.equal(badRef.status, 422)
  assert.ok(badRef.body.errors.refLevelId)
  const badDate = await psy.post(`/api/v1/cases/${C.open1}/talk-records`, body({ keyinDate: 'not-a-date' }))
  assert.equal(badDate.status, 422)
  assert.equal((await psy.post('/api/v1/cases/abc/talk-records', body())).status, 422)
})

test('清單角色範圍：ADMIN 全部、個管員看自己管理的、心理師看自己輸入的；已刪除個案一律排除', async () => {
  const ids = async (account, query = '') => {
    const c = await t.login(account)
    const r = await c.get(`/api/v1/talk-records${query}`)
    assert.equal(r.status, 200)
    assert.equal(r.body.meta.total, r.body.data.length)
    return r.body.data.map(x => x.id).sort((a, b) => a - b)
  }
  const sorted = (...a) => a.sort((x, y) => x - y)
  assert.deepEqual(await ids('boss'), sorted(R.closedByPsy, created.psyOnOpen1, created.psy2OnOpen2))
  assert.deepEqual(await ids('mgr'), sorted(R.closedByPsy, created.psyOnOpen1))
  assert.deepEqual(await ids('psy'), sorted(R.closedByPsy, created.psyOnOpen1))
  assert.deepEqual(await ids('psy2'), [created.psy2OnOpen2])
  assert.deepEqual(await ids('intern'), [])

  // 搜尋：學號完全相符或姓名部分相符，仍受角色範圍限制
  assert.deepEqual(await ids('boss', '?q=S002'), [created.psy2OnOpen2])
  assert.deepEqual(await ids('boss', '?q=' + encodeURIComponent('小')), sorted(R.closedByPsy, created.psyOnOpen1, created.psy2OnOpen2))
  assert.deepEqual(await ids('mgr', '?q=S002'), [])

  // 清單欄位：Tabulator 依賴的關聯
  const boss = await t.login('boss')
  const row = (await boss.get(`/api/v1/talk-records/${created.psyOnOpen1}`)).body.data
  assert.equal(row.refCase.memberUid, 'S001')
  assert.equal(row.refCase.memberDeptFull, '資工1A')
  assert.equal(row.refkeyinUser.username, '心理師')
  assert.equal(row.refProcess.content, '持續晤談')
  assert.equal(row.refLevel.colorValue, '#FF5151')
})

test('分頁：page / pageSize 回傳 meta', async () => {
  const boss = await t.login('boss')
  const r = await boss.get('/api/v1/talk-records?page=1&pageSize=2')
  assert.equal(r.status, 200)
  assert.equal(r.body.data.length, 2)
  assert.deepEqual(r.body.meta, { total: 3, page: 1, pageSize: 2 })
})

test('單筆與個案清單：範圍外 404', async () => {
  const psy2 = await t.login('psy2')
  assert.equal((await psy2.get(`/api/v1/talk-records/${created.psyOnOpen1}`)).status, 404)
  assert.equal((await psy2.get(`/api/v1/talk-records/${R.deletedByPsy}`)).status, 404)
  const mgr = await t.login('mgr')
  const list = await mgr.get(`/api/v1/cases/${C.open1}/talk-records`)
  assert.equal(list.status, 200)
  assert.deepEqual(list.body.data.map(x => x.id), [created.psyOnOpen1])
  assert.equal((await mgr.get('/api/v1/cases/99999/talk-records')).status, 404)
})

test('修改：本人或 ADMIN 可改；只改有給的欄位；他人 403、範圍外 404、已結案 409、空內容 422、改成重複時間 409', async () => {
  const psy = await t.login('psy')
  const r = await psy.patch(`/api/v1/talk-records/${created.psyOnOpen1}`, { talkContent: '修改後內容' })
  assert.equal(r.status, 200)
  assert.equal(r.body.data.talkContent, '修改後內容')
  assert.equal(r.body.data.refTheme, '11,21', '沒給 themes 時不可被清掉')
  assert.equal(r.body.data.processPlan, '持續追蹤')

  const mgr = await t.login('mgr')
  assert.equal((await mgr.patch(`/api/v1/talk-records/${created.psyOnOpen1}`, { talkContent: 'x' })).status, 403)
  const psy2 = await t.login('psy2')
  assert.equal((await psy2.patch(`/api/v1/talk-records/${created.psyOnOpen1}`, { talkContent: 'x' })).status, 404)
  assert.equal((await psy.patch(`/api/v1/talk-records/${R.closedByPsy}`, { talkContent: 'x' })).status, 409)
  assert.equal((await psy.patch(`/api/v1/talk-records/${created.psyOnOpen1}`, {})).status, 422)
  assert.equal((await psy.patch(`/api/v1/talk-records/${created.psyOnOpen1}`, { themes: [] })).status, 422)

  // 再建一筆，然後把它的時間改成與第一筆相同 → 409
  const second = await psy.post(`/api/v1/cases/${C.open1}/talk-records`, body({ keyinDate: '2026-02-10T09:00' }))
  assert.equal(second.status, 201)
  assert.equal((await psy.patch(`/api/v1/talk-records/${second.body.data.id}`, { keyinDate: '2026-02-01T14:00' })).status, 409)

  const boss = await t.login('boss')
  const byAdmin = await boss.patch(`/api/v1/talk-records/${R.closedByPsy}`, { themes: [41] })
  assert.equal(byAdmin.status, 200)
  // models/talkrecord.js 把 refTheme 宣告成 INTEGER（資料表實際是 STRING），SQLite 會把單一數字轉成整數
  assert.equal(String(byAdmin.body.data.refTheme), '41')
  assert.equal(byAdmin.body.data.keyinUser, 'psy', 'ADMIN 修改不改變輸入者')
})

test('刪除：範圍外 404、他人 403、本人 204 後查不到', async () => {
  const psy2 = await t.login('psy2')
  assert.equal((await psy2.del(`/api/v1/talk-records/${created.psyOnOpen1}`)).status, 404)
  const mgr = await t.login('mgr')
  assert.equal((await mgr.del(`/api/v1/talk-records/${created.psyOnOpen1}`)).status, 403)
  const psy = await t.login('psy')
  assert.equal((await psy.del(`/api/v1/talk-records/${created.psyOnOpen1}`)).status, 204)
  assert.equal((await psy.get(`/api/v1/talk-records/${created.psyOnOpen1}`)).status, 404)
  assert.equal((await psy.del(`/api/v1/talk-records/${created.psyOnOpen1}`)).status, 404)
})

test('頁面：清單、新增、檢視本人紀錄可 render；已結案新增 409、個案不存在 404、非該個案人員 403', async () => {
  const psy = await t.login('psy')
  const list = await psy.get('/talk/listview', { xhr: false })
  assert.equal(list.status, 200)
  assert.match(String(list.body), /tabulatorApi\('\/talk-records'\)/)

  const add = await psy.get(`/talk/view?CaseRecordId=${C.open1}&RecordId=0&CalendarId=0`, { xhr: false })
  assert.equal(add.status, 200)
  assert.match(String(add.body), /送出晤談紀錄/)
  assert.match(String(add.body), /王小明/)

  // 沒有基本資料（refMember 為 null）的個案也要能 render
  const psy2 = await t.login('psy2')
  const own = await psy2.get(`/talk/view?CaseRecordId=0&RecordId=${created.psy2OnOpen2}&CalendarId=0`, { xhr: false })
  assert.equal(own.status, 200)
  assert.match(String(own.body), /id="btn-edit-talkrecord"/)
  assert.match(String(own.body), /value="2026-02-01T14:00"/)
  assert.match(String(own.body), /name="themes" value="31" checked/)

  assert.equal((await psy.get(`/talk/view?CaseRecordId=${C.closed}&RecordId=0`, { xhr: false })).status, 409)
  assert.equal((await psy.get('/talk/view?CaseRecordId=99999&RecordId=0', { xhr: false })).status, 404)
  assert.equal((await psy.get(`/talk/view?CaseRecordId=0&RecordId=${created.psy2OnOpen2}`, { xhr: false })).status, 404)
  const intern = await t.login('intern')
  assert.equal((await intern.get(`/talk/view?CaseRecordId=${C.open1}&RecordId=0`, { xhr: false })).status, 403)

  // 已結案個案的本人紀錄：可檢視但沒有修改按鈕
  const closedView = await psy.get(`/talk/view?CaseRecordId=0&RecordId=${R.closedByPsy}`, { xhr: false })
  assert.equal(closedView.status, 200)
  assert.doesNotMatch(String(closedView.body), /id="btn-edit-talkrecord"/)
})
