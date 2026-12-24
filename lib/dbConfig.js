// @ts-check
'use strict'

/**
 * 資料庫連線設定（取代 config/config.json），值一律來自環境變數（.env）。
 * 程式（models/index.js）與 sequelize-cli（.sequelizerc）共用這個檔案。
 *
 * 使用哪個資料庫由 NODE_ENV 決定：
 * - production：正式庫（DB_*）
 * - development、test：測試庫（TEST_DB_*），開發時不會連到正式資料
 */

require('dotenv').config({ quiet: true })

/**
 * 讀取必填環境變數，缺少時直接報錯（不要用空值連線）
 * @param {string} name
 * @returns {string}
 */
function required (name) {
  const v = process.env[name]
  if (v === undefined || v.trim() === '') {
    throw new Error(`環境變數 ${name} 未設定，請在 .env 設定資料庫連線`)
  }
  return v.trim()
}

/**
 * 讀取布林環境變數
 * @param {string} name
 * @param {boolean} fallback
 * @returns {boolean}
 */
function bool (name, fallback) {
  const v = (process.env[name] ?? '').trim().toLowerCase()
  if (v === 'true') return true
  if (v === 'false') return false
  return fallback
}

/**
 * @param {string} env
 * @returns {import('sequelize').Options & { username: string, password: string, database: string }}
 */
function build (env) {
  const port = Number.parseInt(process.env.DB_PORT ?? '1433', 10)
  return {
    dialect: 'mssql',
    host: required('DB_HOST'),
    port: Number.isInteger(port) ? port : 1433,
    database: required('DB_NAME'),
    username: required('DB_USER'),
    password: process.env.DB_PASSWORD ?? '',
    ...shared(env)
  }
}

/**
 * 正式與測試共用的選項
 * @param {string} env
 */
function shared (env) {
  return {
    timezone: process.env.DB_TIMEZONE?.trim() || '+08:00',
    // 開發環境預設印出 SQL，正式環境預設不印
    logging: bool('DB_LOGGING', env !== 'production') ? console.log : false,
    dialectOptions: {
      options: {
        encrypt: bool('DB_ENCRYPT', false),
        trustServerCertificate: bool('DB_TRUST_SERVER_CERTIFICATE', false)
      }
    }
  }
}

/**
 * 取 TEST_DB_* 的值，未設定時沿用 DB_* 的值
 * @param {string} name 不含前綴的名稱，例如 HOST
 * @returns {string | undefined}
 */
function testOrMain (name) {
  const v = process.env[`TEST_DB_${name}`]
  return v !== undefined && v.trim() !== '' ? v.trim() : process.env[`DB_${name}`]
}

/**
 * 測試資料庫設定（開發模式、npm run test:mssql、npm run test:db:setup 使用）。
 * 自動測試會清空資料表，所以名稱必須含 test 且不可與正式資料庫同名。
 * @param {'development' | 'test'} env
 * @returns {ReturnType<typeof build>}
 */
function buildTest (env) {
  const database = required('TEST_DB_NAME')
  const main = (process.env.DB_NAME ?? '').trim()
  if (!/test/i.test(database) || database.toLowerCase() === main.toLowerCase()) {
    throw new Error(`TEST_DB_NAME=${database} 不安全：測試會清空資料表，名稱必須含 test 且不可等於正式資料庫 DB_NAME`)
  }
  const host = testOrMain('HOST')
  if (host === undefined || host === '') throw new Error('環境變數 TEST_DB_HOST（或 DB_HOST）未設定')
  const port = Number.parseInt(testOrMain('PORT') ?? '1433', 10)
  return {
    dialect: 'mssql',
    host,
    port: Number.isInteger(port) ? port : 1433,
    database,
    username: testOrMain('USER') ?? '',
    password: testOrMain('PASSWORD') ?? '',
    ...shared(env),
    logging: bool('DB_LOGGING', env === 'development') ? console.log : false
  }
}

/**
 * 依環境取得設定（延遲讀取：只有實際使用的環境才檢查必填欄位）
 * @type {Record<'development' | 'production' | 'test', ReturnType<typeof build>>}
 */
const configs = /** @type {Record<'development' | 'production' | 'test', ReturnType<typeof build>>} */ (/** @type {unknown} */ ({}))
Object.defineProperty(configs, 'production', { enumerable: true, get: () => build('production') })
for (const env of /** @type {const} */ (['development', 'test'])) {
  Object.defineProperty(configs, env, { enumerable: true, get: () => buildTest(env) })
}

module.exports = configs
