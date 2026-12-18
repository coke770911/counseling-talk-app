// @ts-check
/**
 * 報表統計卡的計算工具
 */

/** @typedef {Record<string, unknown>} Row */

/**
 * 加總欄位（字串數字也可）
 * @param {Row[]} rows
 * @param {string} key
 * @returns {number}
 */
export function sum (rows, key) {
  return rows.reduce((acc, r) => {
    const n = Number(r[key])
    return acc + (Number.isFinite(n) ? n : 0)
  }, 0)
}

/**
 * 不重複值的數量
 * @param {Row[]} rows
 * @param {string} key
 * @returns {number}
 */
export function distinct (rows, key) {
  return new Set(rows.map(r => r[key]).filter(v => v !== null && v !== undefined && v !== '')).size
}
