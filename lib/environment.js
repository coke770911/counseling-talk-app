// @ts-check
'use strict'

/**
 * 判斷目前是正式或測試環境，並寫進前端首頁，讓畫面顯示環境提醒。
 * 開發模式一律連測試庫（lib/dbConfig.js）；NODE_ENV=production 但資料庫名稱含 test 時也算測試環境。
 */

/** @typedef {'production' | 'test'} EnvironmentKind */

/**
 * - production：正式環境，不顯示提醒
 * - test：連到測試庫，操作不影響正式資料
 * @param {string | undefined} nodeEnv NODE_ENV
 * @param {string | undefined} dbName 正式模式使用的資料庫名稱（DB_NAME）
 * @returns {EnvironmentKind}
 */
function environmentKind (nodeEnv, dbName) {
  return nodeEnv === 'production' && !/test/i.test(dbName ?? '') ? 'production' : 'test'
}

/**
 * 在首頁 <head> 加上環境標記；正式環境原樣回傳
 * @param {string} html
 * @param {EnvironmentKind} kind
 * @returns {string}
 */
function markEnvironment (html, kind) {
  if (kind === 'production') return html
  return html.replace('</head>', `  <meta name="app-environment" content="${kind}">\n  </head>`)
}

module.exports = { environmentKind, markEnvironment }
