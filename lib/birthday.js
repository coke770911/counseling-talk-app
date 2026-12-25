// @ts-check
'use strict'

/**
 * 生日與年齡換算（一律以台灣時區的日期為準）。models/member.js 使用。
 */

/**
 * 轉成台灣時區的 YYYY-MM-DD
 * @param {Date} d
 * @returns {string}
 */
function toTaipeiDate (d) {
  return d.toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' })
}

/**
 * 解析生日：未填或無法解析時回 null
 * @param {unknown} raw 資料庫或表單的原始值
 * @returns {Date | null}
 */
function parseBirthday (raw) {
  if (raw === null || raw === undefined || raw === '') return null
  const d = new Date(/** @type {string | Date} */ (raw))
  return Number.isNaN(d.getTime()) ? null : d
}

/**
 * 依生日計算足歲
 * @param {Date} birthday
 * @param {Date} [now]
 * @returns {number}
 */
function fullAge (birthday, now = new Date()) {
  const [by, bm, bd] = toTaipeiDate(birthday).split('-').map(Number)
  const [ny, nm, nd] = toTaipeiDate(now).split('-').map(Number)
  return ny - by - (nm < bm || (nm === bm && nd < bd) ? 1 : 0)
}

module.exports = { toTaipeiDate, parseBirthday, fullAge }
