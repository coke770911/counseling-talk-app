'use strict'

const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { setup } = require('./helpers')

/** @type {Awaited<ReturnType<typeof setup>>} */
let t
before(async () => { t = await setup() })
after(async () => { await t.close() })

test('速率限制：同一 IP 取驗證碼超過上限回 429 與 Retry-After', async () => {
  const c = t.anon()
  let last
  for (let i = 0; i < 61; i++) last = await c.get('/api/v1/auth/captcha')
  assert.equal(last.status, 429)
  assert.ok(Number(last.headers.get('retry-after')) > 0)
  assert.equal(last.headers.get('content-type'), 'application/problem+json; charset=utf-8')
})
