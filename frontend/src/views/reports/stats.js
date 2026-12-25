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

/**
 * @typedef {object} ChartDimension 圖表的分類方式
 * @property {string} label
 * @property {string} key 資料欄位
 * @property {string[]} [order] 固定顯示順序；未指定時依數值由大到小
 * @property {string} [note] 圖下方說明
 */

/**
 * @typedef {object} ChartMeasure 圖表的計算方式
 * @property {string} label
 * @property {string} unit 單位，例如「人次」
 * @property {(rows: Row[]) => number} value
 */

/** @typedef {{ dimensions: ChartDimension[], measures: ChartMeasure[] }} ChartConfig */

/** 最多顯示的類別數，超過的合併成一項 */
export const MAX_BARS = 20

/**
 * 依欄位分組並計算，供圖表使用
 * @param {Row[]} rows
 * @param {ChartDimension} dimension
 * @param {ChartMeasure} measure
 * @returns {{ name: string, value: number }[]}
 */
export function groupRows (rows, dimension, measure) {
  /** @type {Map<string, Row[]>} */
  const groups = new Map()
  for (const r of rows) {
    const raw = r[dimension.key]
    const name = raw === null || raw === undefined || String(raw).trim() === '' ? '未填' : String(raw).trim()
    const list = groups.get(name)
    if (list === undefined) groups.set(name, [r])
    else list.push(r)
  }
  const items = [...groups].map(([name, list]) => ({ name, value: measure.value(list) }))
  const { order } = dimension
  if (order !== undefined) {
    /** @param {string} n */
    const rank = (n) => (order.includes(n) ? order.indexOf(n) : order.length)
    return items.sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name, 'zh-Hant'))
  }
  items.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'zh-Hant'))
  if (items.length <= MAX_BARS) return items
  const shown = items.slice(0, MAX_BARS - 1)
  const names = new Set(shown.map(i => i.name))
  const rest = [...groups].filter(([name]) => !names.has(name))
  return [...shown, { name: `其餘 ${rest.length} 項`, value: measure.value(rest.flatMap(([, list]) => list)) }]
}
