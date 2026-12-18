// @ts-check
'use strict'

/**
 * 以 SQL Server 測試庫執行全部測試（npm run test:mssql）。
 * 測試會清空測試庫的資料表；資料庫名稱的安全檢查在 lib/dbConfig.js 與 test/helpers.js。
 */

const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const testDir = path.join(__dirname, '..', '..', 'test')
const files = fs.readdirSync(testDir)
  .filter(f => f.endsWith('.test.js'))
  .map(f => path.join(testDir, f))

const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...files], {
  stdio: 'inherit',
  env: { ...process.env, TEST_DB: 'mssql' }
})
process.exitCode = result.status ?? 1
