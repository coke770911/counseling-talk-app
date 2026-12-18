// @ts-check
'use strict'

const crypto = require('node:crypto')

/**
 * 本機密碼雜湊（沿用舊資料的 MD5 十六進位格式，與既有 UserData.password 相容）。
 * TODO：之後改用 crypto.scrypt，並在使用者下次登入成功時自動轉換舊雜湊。
 * @param {string} password
 * @returns {string}
 */
function legacyHash (password) {
  return crypto.createHash('md5').update(password, 'utf8').digest('hex')
}

module.exports = { legacyHash }
