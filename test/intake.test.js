'use strict'

const { test, before, after, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const { setup } = require('./helpers')

const KEY = 'k'.repeat(40)
/** @type {Awaited<ReturnType<typeof setup>>} */
let t
let originalQuery
/** 教務處的模擬狀態：ok 有資料、empty 查無、error 無法連線 */
let school = 'ok'

before(async () => {
  t = await setup()
  originalQuery = t.db.sequelize.query
  t.db.sequelize.query = async function (sql, opts) {
    if (typeof sql === 'string' && sql.startsWith('[dbo].[getMemberData]')) {
      if (school === 'error') throw new Error('linked server down')
      if (school === 'empty') return []
      return [{ chi_name: '測試生', dept_name: '材織系', degree: '1', class: 'A', sex: '男', birthday: '2007/3/5', mobile: '0900000000' }]
    }
    return originalQuery.apply(this, [sql, opts])
  }
})
after(async () => { t.db.sequelize.query = originalQuery; await t.close() })
beforeEach(() => { school = 'ok'; process.env.INTAKE_API_KEY = KEY; process.env.INTAKE_ALLOWED_IPS = '' })

let seq = 0
const form = (over = {}) => ({
  requestId: `R${++seq}`, account: `T${1000 + seq}`, name: '測試生', unit: '日四技材織1年A班', mobile: '0912-345678',
  services: ['counseling', 'test'], topics: ['情緒困擾', '睡眠困擾'], tests: ['賴氏人格測驗'],
  preferredTimes: [{ start: '2027-01-05 14:00', end: '2027-01-05 15:00' }, { start: '2027-01-06T10:00', end: '2027-01-06T11:00' }],
  ...over
})
// 對方系統不帶 cookie，也不帶 X-Requested-With
const send = (body, headers = { Authorization: `Bearer ${KEY}` }) =>
  t.anon().post('/api/v1/external/intake-requests', body, { xhr: false, headers })
const tick = () => new Promise(resolve => setTimeout(resolve, 80))
const plan = (over = {}) => ({
  title: '初談', start: '2027-01-05T06:00:00.000Z', end: '2027-01-05T07:00:00.000Z', caseAssign: 'psy',
  roomId: 1, memberIdentity: 1, memberSource: 1, caseManage: 'mgr', ...over
})

test('金鑰：未設定 503、沒帶或錯誤 401、來源 IP 不符 403；登入 cookie 不能代替金鑰', async () => {
  assert.equal((await send(form(), {})).status, 401)
  assert.equal((await send(form(), { Authorization: 'Bearer wrong' })).status, 401)
  const boss = await t.login('boss')
  assert.equal((await boss.post('/api/v1/external/intake-requests', form())).status, 401)
  process.env.INTAKE_ALLOWED_IPS = '10.0.0.1'
  assert.equal((await send(form())).status, 403)
  process.env.INTAKE_ALLOWED_IPS = '10.0.0.1, 127.0.0.1'
  assert.equal((await send(form())).status, 201)
  process.env.INTAKE_API_KEY = ''
  assert.equal((await send(form())).status, 503)
  process.env.INTAKE_API_KEY = 'short'
  assert.equal((await send(form(), { Authorization: 'Bearer short' })).status, 503)
})

test('收件：完整保存表單，只回收件資訊，通知有權限的管理者', async () => {
  const f = form()
  const r = await send(f)
  assert.equal(r.status, 201)
  assert.deepEqual(Object.keys(r.body.data).sort(), ['id', 'receivedAt', 'requestId'])
  const row = await t.db.IntakeRequest.findOne({ where: { requestId: f.requestId } })
  assert.deepEqual(row.services, ['心理師個別晤談', '心理測驗'])
  assert.deepEqual(row.topics, f.topics)
  assert.deepEqual(row.tests, f.tests)
  // 沒有時區的時間視為台灣時間
  assert.equal(row.preferredTimes[0].start, '2027-01-05T06:00:00.000Z')
  assert.equal(row.preferredTimes[1].end, '2027-01-06T03:00:00.000Z')
  await tick()
  const sent = await t.db.Notification.findAll({ where: { type: 'intake.requested', link: `/calendar?intake=${row.id}` } })
  assert.deepEqual(sent.map(n => n.userId), [2]) // 只有 boss；系統帳號與其他角色不通知
  assert.equal(await t.db.AuditLog.count({ where: { resource: 'intake', action: 'create', resourceId: String(row.id) } }), 1)
})

test('重送：相同 requestId 不重複建立與通知，同時送達也只有一筆；別人用同一編號 409', async () => {
  const f = form()
  const rs = await Promise.all([send(f), send(f), send(f)])
  assert.deepEqual(rs.map(r => r.status).sort(), [200, 200, 201])
  assert.equal(new Set(rs.map(r => r.body.data.id)).size, 1)
  assert.equal(await t.db.IntakeRequest.count({ where: { requestId: f.requestId } }), 1)
  await tick()
  assert.equal(await t.db.Notification.count({ where: { link: `/calendar?intake=${rs[0].body.data.id}` } }), 1)
  assert.equal((await send({ ...f, account: 'OTHER' })).status, 409)
})

test('欄位驗證：422 並指出欄位', async () => {
  const bad = async (over, key) => {
    const r = await send(form(over))
    assert.equal(r.status, 422, key)
    assert.ok(key in r.body.errors, `${key}: ${JSON.stringify(r.body.errors)}`)
  }
  await bad({ requestId: undefined }, 'requestId')
  await bad({ account: '' }, 'account')
  await bad({ mobile: 'abc' }, 'mobile')
  await bad({ services: [] }, 'services')
  await bad({ services: ['xx'] }, 'services.0')
  await bad({ topics: '情緒困擾' }, 'topics')
  await bad({ preferredTimes: [] }, 'preferredTimes')
  await bad({ preferredTimes: [{ start: '2027-02-31 10:00', end: '2027-03-01 11:00' }] }, 'preferredTimes.0.start')
  await bad({ preferredTimes: [{ start: '2027-01-05 25:00', end: '2027-01-06 11:00' }] }, 'preferredTimes.0.start')
  await bad({ preferredTimes: [{ start: '2027-01-05 15:00', end: '2027-01-05 14:00' }] }, 'preferredTimes.0.end')
})

test('權限：沒有 intake.manage 的角色 403，未登入 401', async () => {
  for (const a of ['mgr', 'psy']) assert.equal((await (await t.login(a)).get('/api/v1/intake-requests')).status, 403)
  assert.equal((await t.anon().get('/api/v1/intake-requests')).status, 401)
})

test('安排：建立基本資料、個案與行事曆，通知心理師；重複送出 409', async () => {
  const boss = await t.login('boss')
  const f = form()
  const { id } = (await send(f)).body.data
  const d = (await boss.get(`/api/v1/intake-requests/${id}`)).body.data
  assert.equal(d.student.dept, '材織系')
  assert.equal(d.openCase, null)

  // 記憶體 SQLite 只有一條連線，無法同時開兩個交易，這裡依序送兩次
  const first = await boss.post(`/api/v1/intake-requests/${id}/schedule`, plan())
  assert.equal(first.status, 200)
  assert.equal((await boss.post(`/api/v1/intake-requests/${id}/schedule`, plan())).status, 409)
  const done = first.body.data
  const member = await t.db.Member.findOne({ where: { uid: f.account } })
  assert.equal(member.mobile, f.mobile)
  assert.equal(member.birthday, '2007-03-05')
  const c = await t.db.CaseRecord.findByPk(done.caseId)
  assert.equal(c.caseAssign, 'psy'); assert.equal(c.caseManage, 'mgr'); assert.equal(c.memberDept, '材織系')
  assert.equal(await t.db.CaseRecord.count({ where: { memberUid: f.account } }), 1)
  const ev = await t.db.Calendar.findByPk(done.calendarId)
  assert.equal(ev.caserecordId, c.id); assert.equal(ev.roomId, 1); assert.equal(ev.title, '心理師&初談')
  await tick()
  assert.equal(await t.db.Notification.count({ where: { userId: 4, type: 'case.assigned', link: `/cases?open=${c.id}` } }), 1)
  assert.ok(!(await boss.get('/api/v1/intake-requests')).body.data.some(x => x.id === id))
})

test('安排：已有未結案個案時沿用並可改派，不覆蓋既有基本資料', async () => {
  const boss = await t.login('boss')
  const f = form()
  await t.db.Member.create({ uid: f.account, name: '測試生', mobile: '0999', creator: 'mgr', editor: 'mgr' })
  const old = await t.db.CaseRecord.create({ memberUid: f.account, memberName: '測試生', memberIdentity: 1, memberSource: 2, caseCreator: 'mgr', caseManage: 'mgr', caseAssign: 'psy2', isClose: false })
  const { id } = (await send(f)).body.data
  assert.equal((await boss.get(`/api/v1/intake-requests/${id}`)).body.data.openCase.id, old.id)
  const r = await boss.post(`/api/v1/intake-requests/${id}/schedule`, plan({ memberIdentity: undefined, memberSource: undefined, caseManage: undefined }))
  assert.equal(r.status, 200)
  assert.equal(r.body.data.caseId, old.id)
  await old.reload()
  assert.equal(old.caseAssign, 'psy'); assert.equal(old.caseManage, 'mgr')
  assert.equal((await t.db.Member.findOne({ where: { uid: f.account } })).mobile, '0999')
})

test('安排失敗時整筆還原，仍留在待安排；教務處無法連線 503；教務處查無此人用預約資料建檔', async () => {
  const boss = await t.login('boss')
  const f = form({ account: 'staff.a', unit: '學務處' })
  const { id } = (await send(f)).body.data
  const url = `/api/v1/intake-requests/${id}/schedule`
  assert.equal((await boss.post(url, plan({ memberSource: undefined }))).status, 422)
  assert.equal((await boss.post(url, plan({ caseAssign: 'nobody' }))).status, 422)
  assert.equal((await boss.post(url, plan({ end: '2027-01-05T05:00:00.000Z' }))).status, 422)
  school = 'error'
  assert.equal((await boss.get(`/api/v1/intake-requests/${id}`)).status, 200)
  assert.equal((await boss.post(url, plan())).status, 503)
  assert.equal((await t.db.IntakeRequest.findByPk(id)).status, 'pending')
  assert.equal(await t.db.Member.count({ where: { uid: 'staff.a' } }), 0)
  school = 'empty'
  assert.equal((await boss.post(url, plan())).status, 200)
  assert.equal((await t.db.Member.findOne({ where: { uid: 'staff.a' } })).dept, '學務處')
})

test('取消：只能取消待安排的預約', async () => {
  const boss = await t.login('boss')
  const { id } = (await send(form())).body.data
  assert.equal((await boss.post(`/api/v1/intake-requests/${id}/cancel`)).status, 204)
  assert.equal((await boss.post(`/api/v1/intake-requests/${id}/cancel`)).status, 409)
  assert.equal((await boss.post(`/api/v1/intake-requests/${id}/schedule`, plan())).status, 409)
  assert.equal((await boss.post('/api/v1/intake-requests/99999/cancel')).status, 404)
})
