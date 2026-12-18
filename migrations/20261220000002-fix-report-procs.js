'use strict'
/**
 * 修正三支報表預存程序（getDeptTalkCount、getTalkAllRecord、getCaseAllRecord）：
 * 結束日整天都算、學群系所「人數」改為不重複學生、排除已刪除的個案／晤談紀錄。
 * 修改內容見 lib/reportProcs.js（讀出現有定義後局部取代，不把連結伺服器位址放進版控）。
 * @type {import('sequelize-cli').Migration}
 */
const { PROC_NAMES, patchDefinition, unpatchDefinition, toAlter } = require('../lib/reportProcs')

/**
 * @param {import('sequelize').QueryInterface} queryInterface
 * @param {(name: string, def: string) => string} transform
 */
async function rewrite (queryInterface, transform) {
  const seq = queryInterface.sequelize
  // 先全部檢查過再改，任何一支對不上就整個不改
  /** @type {Array<[string, string]>} */
  const plans = []
  for (const name of PROC_NAMES) {
    const [rows] = /** @type {[Array<{ d: string | null }>, unknown]} */ (
      await seq.query('SELECT OBJECT_DEFINITION(OBJECT_ID(:n)) AS d', { replacements: { n: `dbo.${name}` } }))
    const def = rows[0]?.d ?? null
    // 新建的空資料庫（例如測試庫剛建立）還沒有預存程序：略過，複製時會套用同樣的修正
    if (def === null) continue
    const next = transform(name, def)
    if (next !== def) plans.push([name, toAlter(next)])
  }
  for (const [, sql] of plans) await seq.query(sql)
}

module.exports = {
  async up (queryInterface) {
    await rewrite(queryInterface, patchDefinition)
  },
  async down (queryInterface) {
    await rewrite(queryInterface, unpatchDefinition)
  }
}
