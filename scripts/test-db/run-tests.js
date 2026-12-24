// @ts-check
'use strict'

/**
 * 以 SQL Server 測試庫執行全部測試（npm run test:mssql -- --wipe）。
 * 測試庫平常也供開發使用，必須加上 --wipe 明確同意清空才會執行。
 * 測試會清空測試庫的資料表；資料庫名稱的安全檢查在 lib/dbConfig.js 與 test/helpers.js。
 */

const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

if (!process.argv.includes('--wipe')) {
  console.error('這會清空測試庫的所有資料。確定要執行請用：npm run test:mssql -- --wipe')
  process.exit(1)
}

const testDir = path.join(__dirname, '..', '..', 'test')
const files = fs.readdirSync(testDir)
  .filter(f => f.endsWith('.test.js'))
  .map(f => path.join(testDir, f))

const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...files], {
  stdio: 'inherit',
  env: { ...process.env, TEST_DB: 'mssql' }
})
process.exitCode = result.status ?? 1
