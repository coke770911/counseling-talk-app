// @ts-check
'use strict'

const { z } = require('zod')
const { ApiError } = require('./errors')

// zod 內建錯誤訊息一律用繁體中文（未自訂訊息的欄位才會用到）
z.config(z.locales.zhTW())

/**
 * 以 zod schema 驗證外部輸入，失敗時丟出 422（含各欄位錯誤）。
 * @template {z.ZodType} S
 * @param {S} schema
 * @param {unknown} input
 * @returns {z.infer<S>}
 */
function parse (schema, input) {
  const result = schema.safeParse(input)
  if (result.success) return result.data
  /** @type {Record<string, string>} */
  const errors = {}
  for (const issue of result.error.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_'
    if (!(key in errors)) errors[key] = issue.message
  }
  throw new ApiError(422, '資料驗證失敗', { errors })
}

/* ---------- 常用欄位 ---------- */

/** 正整數 id（路徑或查詢參數為字串，自動轉型） */
const id = z.coerce.number({ error: '編號格式錯誤' }).int('編號格式錯誤').positive('編號格式錯誤')

/** 布林：接受 true/false、1/0、'1'/'0'、'true'/'false'、'on' */
const bool = z.union([
  z.boolean(),
  z.literal(1).transform(() => true),
  z.literal(0).transform(() => false),
  z.enum(['1', 'true', 'on']).transform(() => true),
  z.enum(['0', 'false', '']).transform(() => false)
])

/** 可解析成日期的字串（ISO 8601 或 'YYYY-MM-DD HH:mm'） */
const dateTime = z.string().trim().min(1).refine(v => !Number.isNaN(Date.parse(v)), { message: '日期格式錯誤' })

/** 修剪空白的字串 */
const text = (max = 255) => z.string().trim().max(max)

/** 必填字串 */
const requiredText = (max = 255) => z.string().trim().min(1, '必填').max(max)

/** 色碼 #RRGGBB */
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, '色碼格式錯誤')

/** 主題 id 陣列（接受陣列或逗號分隔字串），回傳逗號分隔字串以符合資料表欄位 */
const themeIds = z.union([z.array(z.coerce.number().int().positive()), z.string()])
  .transform(v => Array.isArray(v) ? v : v.split(',').filter(s => s.trim() !== '').map(Number))
  .pipe(z.array(z.number().int().positive()).min(1, '至少選擇一個主題'))
  .transform(v => v.join(','))

/** 分頁參數（皆為選填；未提供 page 時回傳全部） */
const pagination = z.object({
  page: z.coerce.number().int().positive().optional(),
  pageSize: z.coerce.number().int().min(1).max(500).optional()
})

module.exports = { z, parse, id, bool, dateTime, text, requiredText, color, themeIds, pagination }
