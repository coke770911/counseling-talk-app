// @ts-check
/**
 * 後端 /api/v1 的呼叫工具。
 * - 成功回應格式 { data, meta }；錯誤為 application/problem+json
 * - 寫入請求自動帶 X-Requested-With（後端 CSRF 檢查）
 * - 401 時呼叫 onUnauthorized（導回登入頁）；登入請求以 skipAuthRedirect 略過
 */

/**
 * @typedef {object} RequestOptions
 * @property {Record<string, string | number | boolean | null | undefined>} [params] 查詢字串
 * @property {unknown} [body] JSON 本文
 * @property {boolean} [skipAuthRedirect] 401 時不導回登入頁（登入、取得目前使用者）
 * @property {AbortSignal} [signal]
 */

/**
 * @template T
 * @typedef {object} ApiResult
 * @property {T} data
 * @property {Record<string, unknown> | undefined} meta
 */

export class ApiError extends Error {
  /**
   * @param {number} status
   * @param {string} title
   * @param {{ detail?: string, errors?: Record<string, string> }} [extra]
   */
  constructor (status, title, extra = {}) {
    super(extra.detail ?? title)
    this.name = 'ApiError'
    this.status = status
    this.title = title
    this.detail = extra.detail
    /** 欄位錯誤（422） */
    this.errors = extra.errors ?? {}
  }
}

/** @type {() => void} */
let unauthorizedHandler = () => {}

/** 設定 401 的處理方式（由 router 設定） @param {() => void} fn */
export function onUnauthorized (fn) {
  unauthorizedHandler = fn
}

/**
 * @param {RequestOptions['params']} params
 * @returns {string}
 */
function toQuery (params) {
  if (!params) return ''
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue
    q.set(k, String(v))
  }
  const s = q.toString()
  return s ? `?${s}` : ''
}

/**
 * @template T
 * @param {string} method
 * @param {string} url 以 /api/v1 之後的路徑，例如 /rooms
 * @param {RequestOptions} [opts]
 * @returns {Promise<ApiResult<T>>}
 */
export async function request (method, url, opts = {}) {
  /** @type {Record<string, string>} */
  const headers = { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' }
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json'

  /** @type {Response} */
  let res
  try {
    res = await fetch(`/api/v1${url}${toQuery(opts.params)}`, {
      method,
      headers,
      credentials: 'same-origin',
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: opts.signal
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new ApiError(0, '無法連線到伺服器，請檢查網路後再試一次。')
  }

  if (res.status === 204) return { data: /** @type {T} */ (/** @type {unknown} */ (null)), meta: undefined }

  const text = await res.text()
  /** @type {unknown} */
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { json = null }

  if (!res.ok) {
    if (res.status === 401 && !opts.skipAuthRedirect) unauthorizedHandler()
    const p = /** @type {{ title?: string, detail?: string, errors?: Record<string, string> } | null} */ (json)
    throw new ApiError(res.status, p?.title ?? `請求失敗（${res.status}）`, {
      detail: p?.detail, errors: p?.errors
    })
  }

  const body = /** @type {{ data?: T, meta?: Record<string, unknown> } | null} */ (json)
  return { data: /** @type {T} */ (body?.data ?? null), meta: body?.meta }
}

export const api = {
  /** @template T @param {string} url @param {RequestOptions} [o] @returns {Promise<ApiResult<T>>} */
  get: (url, o) => request('GET', url, o),
  /** @template T @param {string} url @param {unknown} [body] @param {RequestOptions} [o] @returns {Promise<ApiResult<T>>} */
  post: (url, body, o) => request('POST', url, { ...o, body }),
  /** @template T @param {string} url @param {unknown} [body] @param {RequestOptions} [o] @returns {Promise<ApiResult<T>>} */
  patch: (url, body, o) => request('PATCH', url, { ...o, body }),
  /** @template T @param {string} url @param {unknown} [body] @param {RequestOptions} [o] @returns {Promise<ApiResult<T>>} */
  put: (url, body, o) => request('PUT', url, { ...o, body }),
  /** @template T @param {string} url @param {RequestOptions} [o] @returns {Promise<ApiResult<T>>} */
  del: (url, o) => request('DELETE', url, o)
}

/**
 * 把錯誤轉成給使用者看的訊息（不顯示伺服器內部細節）
 * @param {unknown} err
 * @param {string} [fallback]
 * @returns {string}
 */
export function errorMessage (err, fallback = '操作失敗，請稍後再試。') {
  if (err instanceof ApiError) {
    const fieldMsgs = Object.values(err.errors)
    if (fieldMsgs.length > 0) return fieldMsgs.join('；')
    return err.detail ?? err.title ?? fallback
  }
  return fallback
}
