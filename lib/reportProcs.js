// @ts-check
'use strict'

/**
 * 報表預存程序的修正（migration 20261220000002 與測試庫建置共用）。
 *
 * 預存程序內含校務系統的連結伺服器位址，不放進版控：
 * 這裡只記錄「要改哪幾段」，執行時讀出資料庫裡現有的定義，局部取代後再 ALTER。
 *
 * 修正內容：
 * 1. 結束日整天都算：BETWEEN @sdate AND @edate（@edate 只到當天 00:00）
 *    → >= @sdate AND < 結束日隔天 00:00
 * 2. 學群系所統計的「人數」改為不重複學生（原本是個案數，同一學生多個個案會重複計算）
 * 3. 排除已刪除的個案／晤談紀錄
 */

/** 修正後的日期條件（也用來判斷是否已修正） */
const RANGE = 'CAST(tk.keyinDate AS DATETIME) >= @sdate AND CAST(tk.keyinDate AS DATETIME) < DATEADD(DAY, 1, CAST(@edate AS DATETIME))'
const MARKER = 'DATEADD(DAY, 1, CAST(@edate AS DATETIME))'

/** @typedef {{ from: string, to: string }} Patch */

/** @type {Record<string, Patch[]>} */
const PATCHES = {
  getDeptTalkCount: [
    {
      from: 'WHERE tk.[deletedAt] IS NULL AND CAST(keyinDate AS DATETIME) BETWEEN @sdate AND @edate',
      to: `WHERE tk.[deletedAt] IS NULL AND cr.[deletedAt] IS NULL AND ${RANGE}`
    },
    // 內層依個案分組時一併帶出學號，外層才能計算不重複學生
    { from: 'SELECT [caseId] ,std_dept.coll_name', to: 'SELECT [caseId] ,cr.memberUid ,std_dept.coll_name' },
    { from: 'GROUP BY [caseId] ,std_dept.coll_name', to: 'GROUP BY [caseId] ,cr.memberUid ,std_dept.coll_name' },
    { from: 'COUNT(caseCount) AS countPop', to: 'COUNT(DISTINCT memberUid) AS countPop' }
  ],
  getTalkAllRecord: [
    {
      from: 'WHERE tk.deletedAt IS NULL AND CAST(tk.keyinDate AS DATETIME) BETWEEN @sdate AND @edate',
      to: `WHERE tk.deletedAt IS NULL AND cr.deletedAt IS NULL AND ${RANGE}`
    }
  ],
  getCaseAllRecord: [
    {
      from: 'WHERE cr.deletedAt IS NULL AND CAST(tk.keyinDate AS DATETIME) BETWEEN @sdate AND @edate',
      to: `WHERE cr.deletedAt IS NULL AND tk.deletedAt IS NULL AND ${RANGE}`
    }
  ]
}

/**
 * 把一段文字轉成「空白可任意長度」的正規表示式
 * @param {string} s
 * @returns {RegExp}
 */
function looseRegex (s) {
  const escaped = s.trim().split(/\s+/).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return new RegExp(escaped.join('\\s*'), 'g')
}

/**
 * 依序套用取代；每一段都必須剛好找到一次，否則丟錯（避免改到不預期的版本）
 * @param {string} name
 * @param {string} definition
 * @param {Patch[]} patches
 * @returns {string}
 */
function applyPatches (name, definition, patches) {
  let out = definition
  for (const p of patches) {
    const re = looseRegex(p.from)
    const hits = out.match(re)?.length ?? 0
    if (hits !== 1) throw new Error(`${name}：找不到要修改的片段（或出現 ${hits} 次）：${p.from}`)
    out = out.replace(re, p.to)
  }
  return out
}

/**
 * CREATE PROCEDURE → ALTER PROCEDURE
 * @param {string} definition
 * @returns {string}
 */
function toAlter (definition) {
  return definition.replace(/CREATE(\s+PROC(?:EDURE)?\s)/i, 'ALTER$1')
}

/**
 * 是否已修正
 * @param {string} definition
 * @returns {boolean}
 */
function isPatched (definition) {
  return definition.includes(MARKER)
}

/**
 * 取得修正後的定義（已修正則原樣回傳）
 * @param {string} name 預存程序名稱
 * @param {string} definition 目前的定義
 * @returns {string}
 */
function patchDefinition (name, definition) {
  const patches = PATCHES[name]
  if (patches === undefined || isPatched(definition)) return definition
  return applyPatches(name, definition, patches)
}

/**
 * 還原（migration down 用）
 * @param {string} name
 * @param {string} definition
 * @returns {string}
 */
function unpatchDefinition (name, definition) {
  const patches = PATCHES[name]
  if (patches === undefined || !isPatched(definition)) return definition
  return applyPatches(name, definition, [...patches].reverse().map(p => ({ from: p.to, to: p.from })))
}

module.exports = { PROC_NAMES: Object.keys(PATCHES), patchDefinition, unpatchDefinition, toAlter, isPatched }
