'use strict'

const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { setup } = require('./helpers')

/** @type {Awaited<ReturnType<typeof setup>>} */
let t
before(async () => { t = await setup() })
after(async () => { await t.close() })

const base = {
  uid: 'A1100001', name: '王小明', birthday: '2004-05-10', sex: '男', marry: '0', cardId: 'A123456789',
  dept: '資管系', grade: '二', class: 'A', mobile: '0912000000', isContact: '1', age: '20'
}

test('新增：201 + Location、建檔人取登入者、生日以台灣日期回傳、uid 重複 409', async () => {
  const c = await t.login('mgr')
  const r = await c.post('/api/v1/members', base)
  assert.equal(r.status, 201)
  assert.equal(r.headers.get('location'), '/api/v1/members/A1100001')
  assert.equal(r.body.data.creator, 'mgr')
  assert.equal(r.body.data.editor, 'mgr')
  assert.equal(r.body.data.refCreator.username, '個管員')
  assert.equal(r.body.data.birthday, '2004-05-10')
  assert.equal(r.body.data.marry, false)
  assert.equal(r.body.data.isContact, true)
  assert.equal(typeof r.body.data.age, 'number')

  const dup = await c.post('/api/v1/members', { ...base, name: '別人' })
  assert.equal(dup.status, 409)
})

test('新增驗證：缺 uid、缺姓名、日期錯誤 → 422（不會當掉）', async () => {
  const c = await t.login('mgr')
  const r1 = await c.post('/api/v1/members', { name: '無學號' })
  assert.equal(r1.status, 422)
  assert.ok(r1.body.errors.uid)
  const r2 = await c.post('/api/v1/members', { uid: 'X1' })
  assert.equal(r2.status, 422)
  assert.ok(r2.body.errors.name)
  const r3 = await c.post('/api/v1/members', { uid: 'X2', name: 'x', birthday: 'not-a-date' })
  assert.equal(r3.status, 422)
})

test('沒有生日：回傳 null，不會變成 1970-01-01', async () => {
  const c = await t.login('psy')
  const r = await c.post('/api/v1/members', { uid: 'B2200002', name: '李小華', birthday: '' })
  assert.equal(r.status, 201)
  assert.equal(r.body.data.birthday, null)
  assert.equal(r.body.data.age, null)
})

test('清單與搜尋：學號完全相同或姓名部分相同；分頁；萬用字元不影響', async () => {
  const c = await t.login('psy')
  const all = await c.get('/api/v1/members')
  assert.equal(all.status, 200)
  assert.equal(all.body.meta.total, 2)
  assert.ok(all.body.data[0].deptfull !== undefined)

  assert.deepEqual((await c.get('/api/v1/members?q=A1100001')).body.data.map(m => m.uid), ['A1100001'])
  assert.deepEqual((await c.get('/api/v1/members?q=' + encodeURIComponent('小華'))).body.data.map(m => m.uid), ['B2200002'])
  assert.equal((await c.get('/api/v1/members?q=A110')).body.data.length, 0)
  assert.equal((await c.get('/api/v1/members?q=%25')).body.meta.total, 2) // 只有 % → 視為未輸入

  const page = await c.get('/api/v1/members?page=2&pageSize=1')
  assert.equal(page.body.data.length, 1)
  assert.deepEqual(page.body.meta, { total: 2, page: 2, pageSize: 1 })
  assert.equal((await c.get('/api/v1/members?pageSize=9999')).status, 422)
})

test('單筆：存在回 200、不存在 404', async () => {
  const c = await t.login('psy')
  const r = await c.get('/api/v1/members/A1100001')
  assert.equal(r.status, 200)
  assert.equal(r.body.data.name, '王小明')
  assert.equal((await c.get('/api/v1/members/NOPE')).status, 404)
})

test('修改：只改給的欄位、修改人取登入者、uid 不可改、不存在 404', async () => {
  const c = await t.login('psy')
  const r = await c.patch('/api/v1/members/A1100001', { mobile: '0988000000', uid: 'HACK', marry: '1' })
  assert.equal(r.status, 200)
  assert.equal(r.body.data.uid, 'A1100001')
  assert.equal(r.body.data.mobile, '0988000000')
  assert.equal(r.body.data.marry, true)
  assert.equal(r.body.data.name, '王小明')
  assert.equal(r.body.data.creator, 'mgr')
  assert.equal(r.body.data.editor, 'psy')
  assert.equal(r.body.data.refEditor.username, '心理師')
  assert.equal((await c.patch('/api/v1/members/NOPE', { mobile: '1' })).status, 404)
  assert.equal((await c.patch('/api/v1/members/A1100001', { name: '' })).status, 422)
})

test('刪除不提供：405 並附 Allow', async () => {
  const c = await t.login('boss')
  const r = await c.del('/api/v1/members/A1100001')
  assert.equal(r.status, 405)
  assert.equal(r.headers.get('allow'), 'GET, PATCH')
  assert.equal((await c.get('/api/v1/members/A1100001')).status, 200)
})

test('校務資料：參數化呼叫預存程序；查無資料 404', async () => {
  const c = await t.login('mgr')
  const original = t.db.sequelize.query
  const calls = []
  t.db.sequelize.query = async (sql, opts) => {
    calls.push([sql, opts])
    return opts.replacements.uid === 'A1100001' ? [{ chi_name: '王小明', id_no: 'A123456789' }] : []
  }
  try {
    const r = await c.get('/api/v1/members/A1100001/school-profile')
    assert.equal(r.status, 200)
    assert.equal(r.body.data.chi_name, '王小明')
    assert.equal(calls[0][0], '[dbo].[getMemberData] :uid')
    assert.deepEqual(calls[0][1].replacements, { uid: 'A1100001' })
    assert.equal((await c.get('/api/v1/members/' + encodeURIComponent("x' OR 1=1") + '/school-profile')).status, 404)
    assert.deepEqual(calls[1][1].replacements, { uid: "x' OR 1=1" })
  } finally {
    t.db.sequelize.query = original
  }
})

test('未登入不可存取', async () => {
  assert.equal((await t.anon().get('/api/v1/members')).status, 401)
})

test('開啟時同步教務處資料：只更新有值且不同的欄位；查無或連線失敗不更新', async () => {
  const c = await t.login('mgr')
  await t.db.Member.create({
    uid: 'S2001', name: '林同學', dept: '舊系所', grade: '1', class: 'A', mobile: '0900000000',
    contactName: '原聯絡人', address: '人工填寫地址', creator: 'mgr', editor: 'mgr', isContact: true, marry: false
  })
  const original = t.db.sequelize.query
  /** 校務資料：S2001 有資料，S_ERR 模擬連線失敗 */
  let mode = 'ok'
  t.db.sequelize.query = async function (sql, opts) {
    if (typeof sql === 'string' && sql.startsWith('[dbo].[getMemberData]')) {
      if (mode === 'error') throw new Error('linked server down')
      if (mode === 'empty') return []
      return [{ chi_name: '林同學', dept_name: '資訊工程系', degree: '2', class: 'A', mobile: '0912345678', tel: '', mail: null, addr: '', spvr_name: '林爸爸', relatn_name: '父子', spvr_tel: '0223456789' }]
    }
    return original.apply(this, [sql, opts])
  }
  try {
    const r = await c.post('/api/v1/members/S2001/sync-school-profile')
    assert.equal(r.status, 200)
    assert.equal(r.body.data.synced, true)
    assert.deepEqual(r.body.data.changed, ['系所', '年級', '行動電話', '緊急聯絡人', '緊急聯絡人關係', '緊急聯絡人電話'])
    const m = r.body.data.member
    assert.equal(m.dept, '資訊工程系')
    assert.equal(m.grade, '2')
    assert.equal(m.contactName, '林爸爸')
    // 教務處沒有值：保留人工資料
    assert.equal(m.address, '人工填寫地址')

    // 再開一次：沒有差異就不更新
    assert.deepEqual((await c.post('/api/v1/members/S2001/sync-school-profile')).body.data.changed, [])

    mode = 'empty'
    const empty = await c.post('/api/v1/members/S2001/sync-school-profile')
    assert.equal(empty.status, 200)
    assert.equal(empty.body.data.synced, false)

    mode = 'error'
    const down = await c.post('/api/v1/members/S2001/sync-school-profile')
    assert.equal(down.status, 200)
    assert.equal(down.body.data.synced, false)
    assert.equal(down.body.data.member.dept, '資訊工程系')

    assert.equal((await c.post('/api/v1/members/NOPE/sync-school-profile')).status, 404)
  } finally {
    t.db.sequelize.query = original
  }
})
