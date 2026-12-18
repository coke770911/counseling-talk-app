// @ts-check
'use strict'

/**
 * 校內帳號密碼驗證（REST / JSON）
 * 端點：POST {AUTH_API_URL}，Header 帶 X-Auth-Key
 * 取代原本的 SOAP GetAeustAuthenticationConnect。
 */

const { z } = require('zod')

/** 預設逾時（毫秒） */
const DEFAULT_TIMEOUT_MS = 8000

/** API 回應格式（外部輸入，先驗證再使用） */
const AuthResponseSchema = z.object({
  Ok: z.boolean(),
  Result: z.string().optional().default(''),
  Code: z.string(),
  DisplayName: z.string().optional().default('')
})

/**
 * 驗證結果：
 * - success：帳密正確
 * - invalid：帳密錯誤（INVALID_CREDENTIALS）
 * - unavailable：驗證服務故障、設定錯誤、逾時、被擋 IP、超過速率等，不可當成密碼錯誤
 * @typedef {{ status: 'success', displayName: string }
 *   | { status: 'invalid' }
 *   | { status: 'unavailable', reason: string }} AuthResult
 */

/**
 * 呼叫校內驗證 API 驗證帳號密碼。
 * 不會丟出例外，所有錯誤都轉成 status: 'unavailable'。
 * @param {string} account
 * @param {string} password
 * @returns {Promise<AuthResult>}
 */
async function verifyCredentials (account, password) {
  const url = process.env.AUTH_API_URL ?? ''
  const apiKey = process.env.AUTH_API_KEY ?? ''
  const timeoutMs = Number.parseInt(process.env.AUTH_API_TIMEOUT_MS ?? '', 10) || DEFAULT_TIMEOUT_MS

  if (url === '' || apiKey === '') {
    return { status: 'unavailable', reason: 'AUTH_API_URL 或 AUTH_API_KEY 未設定' }
  }

  /** @type {Response} */
  let res
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Accept: 'application/json',
        'X-Auth-Key': apiKey
      },
      body: JSON.stringify({ Account: account, Password: password }),
      signal: AbortSignal.timeout(timeoutMs)
    })
  } catch (err) {
    const name = err instanceof Error ? err.name : 'UnknownError'
    return { status: 'unavailable', reason: `連線失敗（${name}）` }
  }

  /** @type {unknown} */
  let body
  try {
    body = await res.json()
  } catch {
    return { status: 'unavailable', reason: `回應不是 JSON（HTTP ${res.status}）` }
  }

  const parsed = AuthResponseSchema.safeParse(body)
  if (!parsed.success) {
    return { status: 'unavailable', reason: `回應格式不符（HTTP ${res.status}）` }
  }

  const data = parsed.data
  if (res.ok && data.Ok === true && data.Code === 'OK') {
    return { status: 'success', displayName: data.DisplayName }
  }
  if (data.Code === 'INVALID_CREDENTIALS') {
    return { status: 'invalid' }
  }
  // API_KEY_INVALID / IP_DENIED / RATE_LIMITED / VENDOR_DISABLED / INTERNAL_ERROR ...
  return { status: 'unavailable', reason: `HTTP ${res.status} ${data.Code}` }
}

module.exports = { verifyCredentials }
