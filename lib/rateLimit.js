// @ts-check
'use strict'

/**
 * 簡易固定視窗速率限制（每個 IP 在時間窗內的次數上限），存在記憶體中。
 * 單一 Node 程序部署（IIS → localhost:8050）即足夠；多程序時需改用共用儲存。
 */

const { ApiError } = require('./errors')

/**
 * @param {{ name: string, windowMs: number, max: number, message?: string }} opts
 * @returns {(req: import('express').Request, res: import('express').Response, next: import('express').NextFunction) => void}
 */
function rateLimit (opts) {
  /** @type {Map<string, { count: number, resetAt: number }>} */
  const hits = new Map()

  // 定期清除過期紀錄，避免記憶體成長
  const sweep = setInterval(() => {
    const now = Date.now()
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k)
  }, Math.max(opts.windowMs, 60_000))
  sweep.unref()

  return (req, res, next) => {
    const key = req.ip ?? 'unknown'
    const now = Date.now()
    let entry = hits.get(key)
    if (entry === undefined || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + opts.windowMs }
      hits.set(key, entry)
    }
    entry.count += 1
    if (entry.count > opts.max) {
      res.set('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)))
      next(new ApiError(429, '請求次數過多', { detail: opts.message ?? '嘗試次數過多，請稍後再試。' }))
      return
    }
    next()
  }
}

module.exports = { rateLimit }
