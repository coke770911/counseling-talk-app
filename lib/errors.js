// @ts-check
'use strict'

/**
 * API 錯誤：由錯誤處理器轉成 RFC 9457 problem+json。
 */
class ApiError extends Error {
  /**
   * @param {number} status HTTP 狀態碼
   * @param {string} title 簡短標題（給使用者看）
   * @param {{ detail?: string, errors?: Record<string, string> }} [extra]
   */
  constructor (status, title, extra = {}) {
    super(title)
    this.name = 'ApiError'
    /** @type {number} */
    this.status = status
    /** @type {string} */
    this.title = title
    /** @type {string | undefined} */
    this.detail = extra.detail
    /** @type {Record<string, string> | undefined} */
    this.errors = extra.errors
  }
}

/** @param {string} [detail] */
const badRequest = (detail) => new ApiError(400, '請求格式錯誤', { detail })
/** @param {string} [detail] */
const unauthorized = (detail) => new ApiError(401, '尚未登入或登入已逾時', { detail })
/** @param {string} [detail] */
const forbidden = (detail) => new ApiError(403, '權限不足', { detail })
/** @param {string} [detail] */
const notFound = (detail) => new ApiError(404, '找不到資料', { detail })
/** @param {string} [detail] */
const conflict = (detail) => new ApiError(409, '資料衝突', { detail })
/** @param {string} [detail] */
const unprocessable = (detail) => new ApiError(422, '資料驗證失敗', { detail })
/** @param {string} [detail] */
const serviceUnavailable = (detail) => new ApiError(503, '服務暫時無法使用', { detail })

module.exports = {
  ApiError,
  badRequest,
  unauthorized,
  forbidden,
  notFound,
  conflict,
  unprocessable,
  serviceUnavailable
}
