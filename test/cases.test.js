'use strict'

const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { setup } = require('./helpers')

/** @type {Awaited<ReturnType<typeof setup>>} */
let t
/** 測試資料的個案 id */
const ids = {}

before(async () => {
  t = await setup()
  const { db } = t
  await db.Member.bulkCreate([
    { id: 1, uid: 'S001', name: '王小明', sex: '男', dept: '資工', grade: '一', class: 'A', creator: 'mgr', editor: 'mgr' },
    { id: 2, uid: 'S002', name: '陳小華', sex: '女', dept: '護理', grade: '二', class: 'B', creator: 'mgr', editor: 'mgr' },
    { id: 3, uid: 'S003', name: '林大同', sex: '男', dept: '機械', grade: '三', class: 'A', creator: 'mgr', editor: 'mgr' }
  ])
  const base = { memberIdentity: 1, memberSource: 1, caseCreator: 'mgr' }
  const c1 = await db.CaseRecord.create({ ...base, memberUid: 'S001', memberName: '王小明', caseManage: 'mgr', caseAssign: 'psy', isClose: false })
  const c2 = await db.CaseRecord.create({ ...base, memberUid: 'S002', memberName: '陳小華', caseManage: 'mgr', caseAssign: 'psy2', isClose: false })
  const c3 = await db.CaseRecord.create({ ...base, memberUid: 'S003', memberName: '林大同', caseManage: 'boss', caseAssign: 'psy', isClose: true })
  ids.c1 = c1.id
  ids.c2 = c2.id
  ids.c3 = c3.id
  await db.TalkRecord.bulkCreate([
    { caseId: c1.id, keyinUser: 'psy', keyinDate: new Date('2026-03-01T10:00:00+08:00'), refProcessesId: 1, refLevelId: 1, refTheme: '11' },
    { caseId: c1.id, keyinUser: 'intern', keyinDate: new Date('2026-04-01T10:00:00+08:00'), refProcessesId: 1, refLevelId: 2, refTheme: '21' }
  ])
})
after(async () => { await t.close() })

test('角色範圍：ADMIN 全部、個管員只看自己管理、心理師只看指派給自己且未結案', async () => {
  const admin = await t.login('boss')
  const all = await admin.get('/api/v1/cases')
  assert.equal(all.status, 200)
  assert.equal(all.body.meta.total, 3)

  const mgr = await t.login('mgr')
  const m = await mgr.get('/api/v1/cases')
  assert.deepEqual(m.body.data.map(x => x.id).sort(), [ids.c1, ids.c2].sort())

  const psy = await t.login('psy')
  const p = await psy.get('/api/v1/cases')
  assert.deepEqual(p.body.data.map(x => x.id), [ids.c1])
  // 心理師只看到自己輸入的晤談紀錄
  assert.equal(p.body.data[0].hasTalkRecord.length, 1)
  assert.equal(p.body.data[0].hasTalkRecord[0].keyinUser, 'psy')
  // 個管員看得到全部晤談紀錄，且含前端使用的關聯欄位
  const c1 = m.body.data.find(x => x.id === ids.c1)
  assert.equal(c1.hasTalkRecord.length, 2)
  assert.equal(c1.refcaseManage.username, '個管員')
  assert.equal(c1.isCloseName, '未結案')
  assert.equal(c1.refLevel, undefined)
})

test('搜尋與狀態篩選：學號完全相符、姓名部分相符', async () => {
  const admin = await t.login('boss')
  assert.deepEqual((await admin.get('/api/v1/cases?q=S002')).body.data.map(x => x.id), [ids.c2])
  assert.deepEqual((await admin.get('/api/v1/cases?q=' + encodeURIComponent('大同'))).body.data.map(x => x.id), [ids.c3])
  assert.deepEqual((await admin.get('/api/v1/cases?status=closed')).body.data.map(x => x.id), [ids.c3])
  assert.equal((await admin.get('/api/v1/cases?status=open')).body.meta.total, 2)
  assert.equal((await admin.get('/api/v1/cases?status=bad')).status, 422)
})

test('單筆：範圍內 200，範圍外 404，id 格式錯誤 422', async () => {
  const psy = await t.login('psy')
  const r = await psy.get(`/api/v1/cases/${ids.c1}`)
  assert.equal(r.status, 200)
  assert.equal(r.body.data.isClose, false)
  assert.equal((await psy.get(`/api/v1/cases/${ids.c2}`)).status, 404)
  assert.equal((await psy.get(`/api/v1/cases/${ids.c3}`)).status, 404) // 已結案不在心理師範圍
  assert.equal((await psy.get('/api/v1/cases/abc')).status, 422)
})

test('建立個案：201 + Location；基本資料不存在 422；同一來源未結案重複 409；人員不存在 422', async () => {
  const mgr = await t.login('mgr')
  const noMember = await mgr.post('/api/v1/cases', { memberUid: 'NOPE', memberIdentity: 1, memberSource: 1 })
  assert.equal(noMember.status, 422)
  assert.ok(noMember.body.errors.memberUid)

  const dup = await mgr.post('/api/v1/cases', { memberUid: 'S001', memberIdentity: 1, memberSource: 1 })
  assert.equal(dup.status, 409)

  const badStaff = await mgr.post('/api/v1/cases', { memberUid: 'S001', memberIdentity: 1, memberSource: 2, caseAssign: 'ghost' })
  assert.equal(badStaff.status, 422)

  const r = await mgr.post('/api/v1/cases', { memberUid: 'S001', memberIdentity: 2, memberSource: 2, caseManage: 'mgr', caseAssign: '' })
  assert.equal(r.status, 201)
  assert.equal(r.headers.get('location'), `/api/v1/cases/${r.body.data.id}`)
  assert.equal(r.body.data.memberName, '王小明')
  assert.equal(r.body.data.caseAssign, null)
  assert.equal(r.body.data.caseCreator, 'mgr')
  ids.c4 = r.body.data.id
})

test('修改個案：只限總個管員與個管員、範圍外 404、改成重複來源 409', async () => {
  const psy = await t.login('psy')
  assert.equal((await psy.patch(`/api/v1/cases/${ids.c1}`, { caseAssign: 'psy2' })).status, 403)

  const mgr = await t.login('mgr')
  assert.equal((await mgr.patch(`/api/v1/cases/${ids.c3}`, { caseAssign: 'psy2' })).status, 404)
  // c4 是 S001 來源 2；改成來源 1 會與 c1 衝突
  assert.equal((await mgr.patch(`/api/v1/cases/${ids.c4}`, { memberSource: 1 })).status, 409)

  const r = await mgr.patch(`/api/v1/cases/${ids.c4}`, { caseAssign: 'psy2' })
  assert.equal(r.status, 200)
  assert.equal(r.body.data.caseAssign, 'psy2')
  assert.equal(r.body.data.memberSource, 2) // 未提供的欄位不變
})

test('刪除個案：只限總個管員，204 後查不到，再刪 404', async () => {
  const mgr = await t.login('mgr')
  assert.equal((await mgr.del(`/api/v1/cases/${ids.c4}`)).status, 403)
  const admin = await t.login('boss')
  assert.equal((await admin.del(`/api/v1/cases/${ids.c4}`)).status, 204)
  assert.equal((await admin.get(`/api/v1/cases/${ids.c4}`)).status, 404)
  assert.equal((await admin.del(`/api/v1/cases/${ids.c4}`)).status, 404)
})

test('結案：沒有晤談紀錄 422；主題必填；成功時同一交易內寫入結案紀錄並把個案改成已結案；再結一次 409', async () => {
  const mgr = await t.login('mgr')
  const body = { closeReason: 1, themes: [11, 21], evaluationAnalysis: '評估', targetAchievement: '達成', processed: '處理', futureAdvice: '建議' }

  // c2 沒有晤談紀錄
  const noTalk = await mgr.post(`/api/v1/cases/${ids.c2}/closure`, body)
  assert.equal(noTalk.status, 422)

  const noTheme = await mgr.post(`/api/v1/cases/${ids.c1}/closure`, { ...body, themes: [] })
  assert.equal(noTheme.status, 422)
  assert.ok(noTheme.body.errors.themes)

  const r = await mgr.post(`/api/v1/cases/${ids.c1}/closure`, body)
  assert.equal(r.status, 201)
  assert.equal(r.headers.get('location'), `/api/v1/cases/${ids.c1}/closure`)
  assert.deepEqual(r.body.data.themes, [11, 21])
  assert.equal(r.body.data.keyinUser, 'mgr')
  const c = await t.db.CaseRecord.findByPk(ids.c1)
  assert.equal(c.isClose, true)

  assert.equal((await mgr.post(`/api/v1/cases/${ids.c1}/closure`, body)).status, 409)
})

test('結案交易：更新個案失敗時，已寫入的結案紀錄一併回滾', async () => {
  const { db } = t
  const c = await db.CaseRecord.create({ memberUid: 'S002', memberName: '陳小華', memberIdentity: 1, memberSource: 2, caseCreator: 'mgr', caseManage: 'mgr', isClose: false })
  await db.TalkRecord.create({ caseId: c.id, keyinUser: 'psy2', keyinDate: new Date(), refProcessesId: 1, refLevelId: 1, refTheme: '11' })
  // 結案紀錄先寫入，接著更新個案時失敗
  const original = db.CaseRecord.prototype.update
  db.CaseRecord.prototype.update = async function () { throw new Error('模擬更新個案失敗') }
  try {
    const mgr = await t.login('mgr')
    const r = await mgr.post(`/api/v1/cases/${c.id}/closure`, { closeReason: 1, themes: '11' })
    assert.equal(r.status, 500)
    assert.equal(r.body.title, '伺服器發生錯誤')
  } finally {
    db.CaseRecord.prototype.update = original
  }
  await c.reload()
  assert.equal(c.isClose, false)
  assert.equal(await db.CloseRecord.count({ where: { caseId: c.id } }), 0)
})

test('結案紀錄查詢與修改：範圍內可讀可改；心理師看不到已結案個案（404）', async () => {
  const mgr = await t.login('mgr')
  const r = await mgr.get(`/api/v1/cases/${ids.c1}/closure`)
  assert.equal(r.status, 200)
  assert.equal(r.body.data.refkeyinUser.username, '個管員')

  const p = await mgr.patch(`/api/v1/cases/${ids.c1}/closure`, { futureAdvice: '持續追蹤', themes: ['31'] })
  assert.equal(p.status, 200)
  assert.equal(p.body.data.futureAdvice, '持續追蹤')
  assert.deepEqual(p.body.data.themes, [31])
  assert.equal(p.body.data.evaluationAnalysis, '評估') // 未提供的欄位不變

  assert.equal((await mgr.get(`/api/v1/cases/${ids.c2}/closure`)).status, 404) // 尚無結案紀錄
  const psy = await t.login('psy')
  assert.equal((await psy.get(`/api/v1/cases/${ids.c1}/closure`)).status, 404)
  assert.equal((await psy.patch(`/api/v1/cases/${ids.c1}/closure`, { futureAdvice: 'x' })).status, 404)
})

test('頁面：清單、個案 modal（新建 / 修改）、結案紀錄表可正常 render；範圍外 404', async () => {
  const mgr = await t.login('mgr')
  const list = await mgr.get('/case/listview', { xhr: false })
  assert.equal(list.status, 200)
  assert.match(String(list.body), /tabulatorApi\('\/cases'\)/)

  const newModal = await mgr.get('/case/view?id=0&memberId=2')
  assert.equal(newModal.status, 200)
  assert.match(String(newModal.body), /陳小華/)
  assert.match(String(newModal.body), /確認送出/)

  const editModal = await mgr.get(`/case/view?id=${ids.c2}`)
  assert.equal(editModal.status, 200)
  assert.match(String(editModal.body), /確認修改/)
  assert.equal((await mgr.get('/case/view?id=0&memberId=999')).status, 404)

  const closePage = await mgr.get(`/close/view?CaseRecordId=${ids.c1}`, { xhr: false })
  assert.equal(closePage.status, 200)
  assert.match(String(closePage.body), /修改結案紀錄/)
  assert.match(String(closePage.body), /2026-03 ~ 2026-04/)

  // 沒有晤談紀錄的個案不可開結案表
  assert.equal((await mgr.get(`/close/view?CaseRecordId=${ids.c2}`, { xhr: false })).status, 422)

  const psy = await t.login('psy')
  assert.equal((await psy.get(`/case/view?id=${ids.c2}`)).status, 404)
  assert.equal((await psy.get(`/close/view?CaseRecordId=${ids.c2}`, { xhr: false })).status, 404)
})
