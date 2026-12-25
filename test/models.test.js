'use strict'

const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { setup } = require('./helpers')
const { fullAge } = require('../lib/birthday')

/** @type {Awaited<ReturnType<typeof setup>>} */
let t
before(async () => { t = await setup() })
after(async () => { await t.close() })

test('Member：沒有生日時生日與年齡為 null，有生日時以台灣日期輸出', () => {
  const { Member } = t.db
  const none = Member.build({ uid: 'M1', birthday: null })
  assert.equal(none.birthday, null)
  assert.equal(none.age, null)
  // 台灣 2004-05-10 00:00 = UTC 前一天 16:00，不可少一天
  const m = Member.build({ uid: 'M2', birthday: new Date('2004-05-09T16:00:00Z') })
  assert.equal(m.birthday, '2004-05-10')
  assert.equal(m.age, fullAge(new Date('2004-05-09T16:00:00Z')))
})

test('fullAge：生日前一天還沒滿歲，生日當天滿歲', () => {
  const b = new Date('2004-05-10T00:00:00+08:00')
  assert.equal(fullAge(b, new Date('2026-05-09T23:59:00+08:00')), 21)
  assert.equal(fullAge(b, new Date('2026-05-10T00:00:00+08:00')), 22)
})

test('Member：uid 必填', async () => {
  await assert.rejects(t.db.Member.create({ name: '無學號' }), /uid/)
})

test('CaseRecord.isAssign：null 與空字串都是未指派', () => {
  const { CaseRecord } = t.db
  assert.equal(CaseRecord.build({ caseAssign: null }).isAssign, '未指派心理師')
  assert.equal(CaseRecord.build({ caseAssign: '' }).isAssign, '未指派心理師')
  assert.equal(CaseRecord.build({ caseAssign: 'psy' }).isAssign, '已指派心理師')
})

test('個案與結案紀錄可以互相關聯查詢，長文字完整保存', async () => {
  const { CaseRecord, CloseRecord } = t.db
  const c = await CaseRecord.create({ memberUid: 'M9', memberName: '測試', memberIdentity: 1, memberSource: 1, caseCreator: 'mgr', isClose: true })
  const text = '測'.repeat(3000)
  await CloseRecord.create({ caseId: c.id, closeReason: 1, keyinUser: 'mgr', refTheme: '11', processed: text })
  const found = await CaseRecord.findByPk(c.id, { include: 'refClosure' })
  assert.equal(found.refClosure.processed, text)
  const back = await CloseRecord.findOne({ where: { caseId: c.id }, include: 'refCase' })
  assert.equal(back.refCase.memberUid, 'M9')
})
