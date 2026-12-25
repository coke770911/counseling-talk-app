'use strict'

const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { setup } = require('./helpers')
const { checkOverdueTalkRecords, sendTodayTalks, runDaily, purgeOldNotifications, twDayStart } = require('../lib/jobs/notifications')

/** @type {Awaited<ReturnType<typeof setup>>} */
let t
before(async () => {
  t = await setup()
  await t.db.Member.create({ uid: 'S100', name: '測試生', sex: '女', dept: '心理', grade: '2', class: 'A' })
})
after(async () => { await t.close() })

/** notify 在交易 commit 後非同步寫入，稍等一下 */
const settle = () => new Promise(resolve => setTimeout(resolve, 150))

/**
 * @param {string} account
 */
async function inbox (account) {
  const c = await t.login(account)
  const r = await c.get('/api/v1/me/notifications')
  assert.equal(r.status, 200)
  return { c, items: r.body.data, meta: r.body.meta }
}

test('建立個案並指派 → 被指派心理師收到 case.assigned；操作者本人不會收到', async () => {
  const mgr = await t.login('mgr')
  const r = await mgr.post('/api/v1/cases', { memberUid: 'S100', memberIdentity: 1, memberSource: 1, caseManage: 'mgr', caseAssign: 'psy' })
  assert.equal(r.status, 201)
  await settle()
  const { items } = await inbox('psy')
  const n = items.find(x => x.type === 'case.assigned')
  assert.ok(n)
  assert.match(n.title, /測試生/)
  assert.equal(n.link, `/cases?open=${r.body.data.id}`)
  assert.equal(n.readAt, null)
  assert.equal((await inbox('mgr')).items.length, 0)
})

test('改派 → 新心理師收到通知；未改派不重複通知', async () => {
  const mgr = await t.login('mgr')
  const list = await mgr.get('/api/v1/cases?q=S100')
  const caseId = list.body.data[0].id
  await mgr.patch(`/api/v1/cases/${caseId}`, { caseAssign: 'psy2' })
  await mgr.patch(`/api/v1/cases/${caseId}`, { memberIdentity: 2 })
  await settle()
  const { items } = await inbox('psy2')
  assert.equal(items.filter(x => x.type === 'case.assigned').length, 1)
})

test('行事曆：替心理師排程 → event.scheduled；移動時間 → event.changed；刪除 → event.cancelled', async () => {
  const mgr = await t.login('mgr')
  const created = await mgr.post('/api/v1/events', {
    title: '晤談', start: '2027-01-04T10:00:00+08:00', end: '2027-01-04T11:00:00+08:00', allDay: false, caseAssign: 'psy', roomId: 1, weekrepeat: 1
  })
  assert.equal(created.status, 201)
  const evId = created.body.data[0].id
  await mgr.patch(`/api/v1/events/${evId}`, { start: '2027-01-04T13:00:00+08:00', end: '2027-01-04T14:00:00+08:00' })
  await mgr.del(`/api/v1/events/${evId}`)
  await settle()
  const { items } = await inbox('psy')
  const types = items.map(x => x.type)
  assert.ok(types.includes('event.scheduled'))
  assert.ok(types.includes('event.changed'))
  assert.ok(types.includes('event.cancelled'))
  const scheduled = items.find(x => x.type === 'event.scheduled')
  assert.match(scheduled.title, /2027-01-04 10:00/)
  assert.match(scheduled.body, /共 2 次/)
  assert.equal(scheduled.link, '/calendar?date=2027-01-04')
})

test('心理師自己排自己的事件不會通知自己', async () => {
  const psy2 = await t.login('psy2')
  const before = (await inbox('psy2')).items.length
  await psy2.post('/api/v1/events', { title: '自排', start: '2027-01-05T10:00:00+08:00', end: '2027-01-05T11:00:00+08:00', allDay: false, caseAssign: 'psy2' })
  await settle()
  assert.equal((await inbox('psy2')).items.length, before)
})

test('交易回滾時不會留下通知', async () => {
  const mgr = await t.login('mgr')
  const before = await t.db.Notification.count()
  // 個案不存在 → 422，整筆回滾
  const r = await mgr.post('/api/v1/events', { title: 'x', start: '2027-01-06T10:00:00+08:00', allDay: false, caseAssign: 'psy', caserecordId: 99999 })
  assert.equal(r.status, 422)
  await settle()
  assert.equal(await t.db.Notification.count(), before)
})

test('已讀：單筆、全部；未讀數量；只能操作自己的通知', async () => {
  const { c, items, meta } = await inbox('psy')
  assert.ok(meta.unread >= 1)
  const first = items[0]
  assert.equal((await c.post(`/api/v1/me/notifications/${first.id}/read`)).status, 204)
  const cnt = await c.get('/api/v1/me/notifications/unread-count')
  assert.equal(cnt.body.data.count, meta.unread - 1)
  // 別人的通知 → 404
  const other = await t.login('psy2')
  assert.equal((await other.post(`/api/v1/me/notifications/${first.id}/read`)).status, 404)
  assert.equal((await c.post('/api/v1/me/notifications/read-all')).status, 204)
  assert.equal((await c.get('/api/v1/me/notifications/unread-count')).body.data.count, 0)
  const unreadOnly = await c.get('/api/v1/me/notifications?unreadOnly=true')
  assert.equal(unreadOnly.body.data.length, 0)
  assert.equal((await t.anon().get('/api/v1/me/notifications')).status, 401)
})

test('結案 → 個管員與心理師收到 case.closed', async () => {
  const mgr = await t.login('mgr')
  const caseId = (await mgr.get('/api/v1/cases?q=S100')).body.data[0].id
  await t.db.TalkRecord.create({ caseId, keyinUser: 'psy2', keyinDate: new Date('2027-01-02T02:00:00Z'), refProcessesId: 1, refLevelId: 1, refTheme: '11', talkContent: 'x', processPlan: '' })
  const psy2 = await t.login('psy2')
  const r = await psy2.post(`/api/v1/cases/${caseId}/closure`, { closeReason: 1, themes: ['11'], evaluationAnalysis: '', targetAchievement: '', processed: '', futureAdvice: '' })
  assert.equal(r.status, 201)
  await settle()
  const m = (await inbox('mgr')).items.find(x => x.type === 'case.closed')
  assert.ok(m)
  assert.equal(m.link, `/cases/${caseId}/closure`)
  // 結案者本人（psy2）不通知自己
  assert.equal((await inbox('psy2')).items.filter(x => x.type === 'case.closed').length, 0)
})

test('晤談紀錄待填：已結束、未連結紀錄、當天沒有紀錄 → 通知一次；有紀錄或已連結則不通知', async () => {
  const db = t.db
  const caseRow = await db.CaseRecord.create({
    memberUid: 'S200', memberName: '待填生', memberIdentity: 1, memberSource: 1, caseCreator: 'mgr', caseManage: 'mgr', caseAssign: 'psy', isClose: false
  })
  const now = new Date('2027-02-10T12:00:00+08:00')
  const mk = (start, extra = {}) => db.Calendar.create({
    title: '晤談', caserecordId: caseRow.id, caseAssign: 'psy', start: new Date(start), end: new Date(new Date(start).getTime() + 3600_000), allDay: false, creator: 'mgr', editor: 'mgr', ...extra
  })
  const overdue = await mk('2027-02-09T10:00:00+08:00')
  await mk('2027-02-08T10:00:00+08:00') // 當天已有紀錄
  await db.TalkRecord.create({ caseId: caseRow.id, keyinUser: 'psy', keyinDate: new Date('2027-02-08T10:05:00+08:00'), refProcessesId: 1, refLevelId: 1, refTheme: '11', talkContent: 'x', processPlan: '' })
  await mk('2027-02-07T10:00:00+08:00', { talkId: 1 }) // 已連結
  await mk('2027-02-10T15:00:00+08:00') // 尚未發生
  await mk('2027-01-01T10:00:00+08:00') // 超過 7 天

  assert.equal(await checkOverdueTalkRecords(now), 1)
  assert.equal(await checkOverdueTalkRecords(now), 0) // 不重複
  const n = (await inbox('psy')).items.find(x => x.type === 'talk.overdue')
  assert.equal(n.link, `/talks/new?caseId=${caseRow.id}&calendarId=${overdue.id}`)
})

test('今日晤談：每位心理師彙整一則、依時間排序；不含結案、未連結個案、其他天；一天只發一次', async () => {
  const db = t.db
  const mkCase = (memberUid, memberName, extra = {}) => db.CaseRecord.create({
    memberUid, memberName, memberIdentity: 1, memberSource: 1, caseCreator: 'mgr', caseManage: 'mgr', caseAssign: 'psy', isClose: false, ...extra
  })
  const a = await mkCase('S301', '甲生')
  const b = await mkCase('S302', '乙生')
  const closed = await mkCase('S303', '結案生', { isClose: true })
  const mk = (start, caserecordId, caseAssign = 'psy') => db.Calendar.create({
    title: '晤談', caserecordId, caseAssign, start: new Date(start), end: new Date(new Date(start).getTime() + 3600_000), allDay: false, creator: 'mgr', editor: 'mgr'
  })
  await mk('2027-03-10T14:00:00+08:00', b.id)
  await mk('2027-03-10T09:00:00+08:00', a.id)
  await mk('2027-03-10T16:00:00+08:00', a.id, 'psy2')
  await mk('2027-03-10T10:00:00+08:00', closed.id)
  await mk('2027-03-10T11:00:00+08:00', 0) // 未連結個案
  await mk('2027-03-09T23:59:00+08:00', a.id) // 前一天
  await mk('2027-03-11T00:00:00+08:00', a.id) // 隔天第一刻
  await mk('2027-03-11T09:00:00+08:00', a.id)

  // 時段外不發
  assert.equal(await runDaily(new Date('2027-03-10T06:59:00+08:00')), 0)
  assert.equal(await runDaily(new Date('2027-03-10T12:00:00+08:00')), 0)
  assert.equal(await runDaily(new Date('2027-03-10T07:00:00+08:00')), 2)
  // 程式重新啟動後再執行也不重複
  assert.equal(await sendTodayTalks(new Date('2027-03-10T08:00:00+08:00')), 0)

  const mine = (await inbox('psy')).items.filter(x => x.type === 'talk.today')
  assert.equal(mine.length, 1)
  assert.equal(mine[0].title, '今日晤談 2 場')
  assert.equal(mine[0].body, '09:00 甲生、14:00 乙生')
  assert.equal(mine[0].link, '/calendar?date=2027-03-10')
  assert.equal((await inbox('psy2')).items.find(x => x.type === 'talk.today').body, '16:00 甲生')
  // 隔天會再發一次
  assert.equal(await runDaily(new Date('2027-03-11T07:03:00+08:00')), 1)
})

test('今日晤談補發：只列還沒結束的晤談；全部結束就不發', async () => {
  const db = t.db
  const a = await db.CaseRecord.findOne({ where: { memberUid: 'S301' } })
  const mk = (start, end, caseAssign, extra = {}) => db.Calendar.create({
    title: '晤談', caserecordId: a.id, caseAssign, start: new Date(start), end: end === null ? null : new Date(end), allDay: false, creator: 'mgr', editor: 'mgr', ...extra
  })
  await mk('2027-04-07T09:00:00+08:00', '2027-04-07T10:00:00+08:00', 'psy') // 已結束
  await mk('2027-04-07T09:30:00+08:00', null, 'psy') // 沒有結束時間，以 1 小時計，已結束
  await mk('2027-04-07T10:30:00+08:00', '2027-04-07T11:30:00+08:00', 'psy') // 進行中
  await mk('2027-04-07T14:00:00+08:00', '2027-04-07T15:00:00+08:00', 'psy')
  await mk('2027-04-07T00:00:00+08:00', null, 'psy', { allDay: true })
  await mk('2027-04-07T08:00:00+08:00', '2027-04-07T09:00:00+08:00', 'psy2') // 全部結束

  assert.equal(await runDaily(new Date('2027-04-07T11:00:00+08:00')), 1)
  const n = (await inbox('psy')).items.find(x => x.link === '/calendar?date=2027-04-07')
  assert.equal(n.title, '今日晤談 3 場')
  assert.equal(n.body, '全天 甲生、10:30 甲生、14:00 甲生')
})

test('清除：只能清除自己的已讀通知；未讀保留；清除後不會重複通知', async () => {
  const db = t.db
  const { c, items } = await inbox('psy')
  const target = items.find(x => x.type === 'talk.overdue')
  assert.equal((await c.del(`/api/v1/me/notifications/${target.id}`)).status, 409) // 未讀
  await c.post(`/api/v1/me/notifications/${target.id}/read`)
  const other = await t.login('psy2')
  assert.equal((await other.del(`/api/v1/me/notifications/${target.id}`)).status, 404)
  assert.equal((await c.del(`/api/v1/me/notifications/${target.id}`)).status, 204)
  assert.equal((await c.del(`/api/v1/me/notifications/${target.id}`)).status, 404)
  assert.ok(!(await inbox('psy')).items.some(x => x.id === target.id))
  // 定時工作再執行也不會重發
  assert.equal(await checkOverdueTalkRecords(new Date('2027-02-10T12:00:00+08:00')), 0)

  // 清除全部已讀：未讀保留、別人的不受影響
  const others = await db.Notification.count({ where: { userId: 6, clearedAt: null } })
  const unread = await db.Notification.create({ userId: 4, type: 'case.closed', title: '未讀', readAt: null })
  assert.equal((await c.del('/api/v1/me/notifications/read')).status, 204)
  const after = await inbox('psy')
  assert.equal(after.meta.read, 0)
  assert.ok(after.items.every(x => x.readAt === null))
  assert.ok(after.items.some(x => x.id === unread.id))
  assert.equal(await db.Notification.count({ where: { userId: 6, clearedAt: null } }), others)
  assert.equal((await t.anon().del('/api/v1/me/notifications/read')).status, 401)
})

test('從事件填寫晤談紀錄會連結事件（calendarId）', async () => {
  const db = t.db
  const caseRow = await db.CaseRecord.findOne({ where: { memberUid: 'S200' } })
  const ev = await db.Calendar.create({ title: '晤談', caserecordId: caseRow.id, caseAssign: 'psy', start: new Date('2027-02-11T10:00:00+08:00'), end: new Date('2027-02-11T11:00:00+08:00'), allDay: false, creator: 'mgr', editor: 'mgr' })
  const psy = await t.login('psy')
  const r = await psy.post(`/api/v1/cases/${caseRow.id}/talk-records`, {
    keyinDate: '2027-02-11T10:00:00+08:00', refProcessesId: 1, refLevelId: 1, themes: ['11'], talkContent: 'x', calendarId: ev.id
  })
  assert.equal(r.status, 201)
  assert.equal((await db.Calendar.findByPk(ev.id)).talkId, r.body.data.id)
})

test('清除 90 天前的通知；台灣日界線計算', async () => {
  const db = t.db
  const old = await db.Notification.create({ userId: 4, type: 'case.closed', title: '舊', readAt: null })
  await db.Notification.update({ createdAt: new Date(Date.now() - 91 * 86400_000) }, { where: { id: old.id }, silent: true })
  assert.ok(await purgeOldNotifications() >= 1)
  assert.equal(await db.Notification.findByPk(old.id), null)
  assert.equal(twDayStart(new Date('2027-02-09T23:30:00+08:00')).toISOString(), '2027-02-08T16:00:00.000Z')
  assert.equal(twDayStart(new Date('2027-02-09T00:10:00+08:00')).toISOString(), '2027-02-08T16:00:00.000Z')
})
