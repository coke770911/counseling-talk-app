// @ts-check
/**
 * 日期與時間格式（一律顯示台灣本地時間）
 */

/** @param {number} n */
const p2 = (n) => String(n).padStart(2, '0')

/**
 * 2026-12-19
 * @param {string | number | Date | null | undefined} v
 * @returns {string}
 */
export function formatDate (v) {
  if (v === null || v === undefined || v === '') return ''
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
}

/**
 * 2026-12-19 14:30
 * @param {string | number | Date | null | undefined} v
 * @returns {string}
 */
export function formatDateTime (v) {
  if (v === null || v === undefined || v === '') return ''
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return ''
  return `${formatDate(d)} ${p2(d.getHours())}:${p2(d.getMinutes())}`
}

/**
 * Naive UI 日期元件使用毫秒時間戳；轉成送給 API 的 ISO 字串
 * @param {number | null | undefined} ts
 * @returns {string | null}
 */
export function tsToIso (ts) {
  return ts === null || ts === undefined ? null : new Date(ts).toISOString()
}

/**
 * API 的 ISO 字串轉成 Naive UI 日期元件的時間戳
 * @param {string | null | undefined} iso
 * @returns {number | null}
 */
export function isoToTs (iso) {
  if (!iso) return null
  const t = new Date(iso).getTime()
  return Number.isNaN(t) ? null : t
}

/**
 * 報表日期參數 YYYY-MM-DD（本地日期）
 * @param {number} ts
 * @returns {string}
 */
export function tsToDateParam (ts) {
  return formatDate(ts)
}
