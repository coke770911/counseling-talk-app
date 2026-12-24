'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { environmentKind, markEnvironment } = require('../lib/environment')

test('環境判斷：只有正式模式連正式庫才算正式環境', () => {
  assert.equal(environmentKind('production', 'Counseling_talk_app'), 'production')
  assert.equal(environmentKind('production', 'Counseling_talk_app_test'), 'test')
  assert.equal(environmentKind('test', undefined), 'test')
  assert.equal(environmentKind('development', 'Counseling_talk_app'), 'test')
  assert.equal(environmentKind(undefined, 'Counseling_talk_app'), 'test')
})

test('首頁標記：正式環境不變動，其他環境加上 meta', () => {
  const html = '<html><head><title>諮商系統</title></head><body></body></html>'
  assert.equal(markEnvironment(html, 'production'), html)
  assert.match(markEnvironment(html, 'test'), /<meta name="app-environment" content="test">\s*<\/head>/)
})

test('資料庫選擇：production 用 DB_*，development 與 test 用 TEST_DB_*（帳密留空沿用）', () => {
  const saved = { ...process.env }
  try {
    Object.assign(process.env, { DB_HOST: 'h1', DB_NAME: 'Prod', DB_USER: 'u1', DB_PASSWORD: 'p1', TEST_DB_NAME: 'Prod_test', TEST_DB_HOST: '', TEST_DB_PORT: '', TEST_DB_USER: '', TEST_DB_PASSWORD: '' })
    const configs = require('../lib/dbConfig')
    assert.equal(configs.production.database, 'Prod')
    for (const env of ['development', 'test']) {
      assert.equal(configs[env].database, 'Prod_test')
      assert.equal(configs[env].host, 'h1')
      assert.equal(configs[env].password, 'p1')
    }
    // 測試庫填成正式庫時拒絕連線
    process.env.TEST_DB_NAME = 'Prod'
    assert.throws(() => configs.development, /不安全/)
  } finally {
    process.env = saved
  }
})
