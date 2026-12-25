// @ts-check
'use strict'

/**
 * 教務處（校務資料庫）的學生資料
 */

const { QueryTypes } = require('sequelize')
const db = require('../models')
const { parseBirthday, toTaipeiDate } = require('./birthday')

/** @typedef {import('../models/types').MemberAttrs} MemberAttrs */

/**
 * 由校務資料庫取得基本資料（預存程序，參數化查詢）；查無資料回 null
 * @param {string} uid
 * @returns {Promise<Record<string, unknown> | null>}
 */
async function fetchSchoolProfile (uid) {
  /** @type {Record<string, unknown>[]} */
  const rows = await db.sequelize.query('[dbo].[getMemberData] :uid', {
    replacements: { uid },
    type: QueryTypes.SELECT,
    nest: true
  })
  return rows[0] ?? null
}

/**
 * 校務資料的值轉成字串
 * @param {unknown} v
 * @returns {string}
 */
function schoolText (v) {
  if (v === null || v === undefined) return ''
  if (typeof v === 'string') return v.trim()
  if (typeof v === 'number') return String(v)
  return ''
}

/**
 * 校務資料的生日（Date 或 YYYY/M/D 字串）→ YYYY-MM-DD；沒有或無法解析回 null
 * @param {unknown} v
 * @returns {string | null}
 */
function schoolBirthday (v) {
  if (v instanceof Date) {
    const d = parseBirthday(v)
    return d === null ? null : toTaipeiDate(d)
  }
  const m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(schoolText(v))
  return m === null ? null : `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
}

/**
 * 校務資料 → 本系統基本資料欄位（建立基本資料用）
 * @param {Record<string, unknown>} d
 */
function toMemberFields (d) {
  return {
    name: schoolText(d.chi_name),
    birthday: schoolBirthday(d.birthday),
    sex: schoolText(d.sex),
    cardId: schoolText(d.id_no),
    dept: schoolText(d.dept_name),
    grade: schoolText(d.degree),
    class: schoolText(d.class),
    mobile: schoolText(d.mobile),
    tel: schoolText(d.tel),
    email: schoolText(d.mail),
    address: schoolText(d.addr),
    regaddress: schoolText(d.nom_addr),
    contactName: schoolText(d.spvr_name),
    contactRelation: schoolText(d.relatn_name),
    contactTel: schoolText(d.spvr_tel)
  }
}

module.exports = { fetchSchoolProfile, schoolText, toMemberFields }
