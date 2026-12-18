// @ts-check
'use strict'

/**
 * 建立／更新 SQL Server 測試資料庫的結構：
 *   1. 對測試庫執行全部 migration（資料表、索引）
 *   2. 從正式庫「唯讀」讀出函式、檢視、預存程序的定義，在測試庫重建
 *      （定義中的連結伺服器名稱原樣保留：測試庫在同一台伺服器，可沿用教務資料）
 *
 * 用法：npm run test:db:setup
 * 前提：DBA 已執行 scripts/test-db/create-database.sql 建好空的測試庫
 */

require('dotenv').config({ quiet: true })
const { patchDefinition } = require('../../lib/reportProcs')
const { execFileSync } = require('node:child_process')
const path = require('node:path')
const { Sequelize, QueryTypes } = require('sequelize')
const configs = require('../../lib/dbConfig')

/** @typedef {{ name: string, type: string, definition: string | null }} ProgObject */

/** 依相依順序建立：函式 → 檢視 → 預存程序 @type {Record<string, number>} */
const TYPE_ORDER = { IF: 0, TF: 1, FN: 2, V: 3, P: 4 }
/** @type {Record<string, string>} */
const DROP_KEYWORD = { IF: 'FUNCTION', TF: 'FUNCTION', FN: 'FUNCTION', V: 'VIEW', P: 'PROCEDURE' }

/**
 * @param {typeof configs.test} c
 */
function connect (c) {
  return new Sequelize(c.database, c.username, c.password, { ...c, logging: false })
}

async function main () {
  const testCfg = configs.test
  const prodCfg = configs.production
  console.log(`測試庫：${testCfg.database}（主機與正式庫${testCfg.host === prodCfg.host ? '相同' : '不同'}）`)

  // 0. 先確認連得上測試庫，連不上時給明確提示
  const probe = connect(testCfg)
  try {
    await probe.authenticate()
  } catch (err) {
    throw new Error(`連不上測試庫 ${testCfg.database}：請確認 DBA 已執行 scripts/test-db/create-database.sql，`
      + `並授權給 ${testCfg.username}（${err instanceof Error ? err.message : String(err)}）`)
  } finally {
    await probe.close()
  }

  // 1. migration：用 sequelize-cli 對 test 環境執行
  const cli = path.join(__dirname, '..', '..', 'node_modules', 'sequelize-cli', 'lib', 'sequelize')
  execFileSync(process.execPath, [cli, 'db:migrate', '--env', 'test'], {
    stdio: 'inherit',
    cwd: path.join(__dirname, '..', '..')
  })

  // 2. 複製可程式物件（正式庫只做 SELECT）
  const prod = connect(prodCfg)
  const test = connect(testCfg)
  try {
    /** @type {ProgObject[]} */
    const objects = await prod.query(
      `SELECT o.name AS name, RTRIM(o.type) AS type, OBJECT_DEFINITION(o.object_id) AS definition
       FROM sys.objects o
       WHERE o.type IN ('IF','TF','FN','V','P') AND o.is_ms_shipped = 0`,
      { type: QueryTypes.SELECT }
    )
    objects.sort((a, b) => (TYPE_ORDER[a.type] ?? 9) - (TYPE_ORDER[b.type] ?? 9))

    const prodDb = prodCfg.database
    for (const o of objects) {
      if (o.definition === null) {
        console.warn(`略過 ${o.name}：無法讀取定義（可能已加密）`)
        continue
      }
      // 定義中指向正式庫本身的三段式名稱改成目前資料庫，避免測試時讀寫到正式資料
      const body = o.definition
        .replaceAll(`[${prodDb}].[dbo].`, '[dbo].')
        .replaceAll(`${prodDb}.dbo.`, 'dbo.')
        // 物件若曾用 sp_rename 改名，定義文字仍是舊名稱（例如 v_UserAccount 的定義寫著 v_UserData），
        // 這裡把 CREATE 後面的名稱換成實際名稱，避免建成別的物件
        .replace(/(CREATE\s+(?:VIEW|PROC(?:EDURE)?|FUNCTION)\s+)[^\s(]+/i, `$1[dbo].[${o.name}]`)
      // 報表預存程序：正式庫尚未執行 migration 20261220000002 時，複製後一併套用修正
      const finalBody = o.type === 'P' ? patchDefinition(o.name, body) : body
      const kw = DROP_KEYWORD[o.type]
      await test.query(`IF OBJECT_ID(N'[dbo].[${o.name}]') IS NOT NULL DROP ${kw} [dbo].[${o.name}]`)
      await test.query(finalBody)
      console.log(`已建立 ${kw.toLowerCase()} ${o.name}`)
    }

    // 3. 檢查：資料表與預存程序都在
    const [{ tables }] = /** @type {{ tables: number }[]} */ (await test.query(
      "SELECT COUNT(*) AS tables FROM sys.tables WHERE name <> 'SequelizeMeta'", { type: QueryTypes.SELECT }))
    const [{ procs }] = /** @type {{ procs: number }[]} */ (await test.query(
      "SELECT COUNT(*) AS procs FROM sys.objects WHERE type IN ('P','V','IF','TF','FN') AND is_ms_shipped = 0", { type: QueryTypes.SELECT }))
    console.log(`完成：資料表 ${tables} 個、函式／檢視／預存程序 ${procs} 個`)
  } finally {
    await prod.close()
    await test.close()
  }
}

main().catch((/** @type {unknown} */ err) => {
  console.error('建立測試資料庫結構失敗：', err instanceof Error ? err.message : err)
  process.exitCode = 1
})
