// @ts-check
'use strict'

/**
 * 操作紀錄
 * - 只記「誰、何時、從哪裡、對什麼、做了什麼」；修改只記欄位名稱，不存資料內容（避免變成第二份敏感資料）
 * - 寫入失敗只記錄到主控台，不影響主要操作
 * - 在資料異動成功後（交易 commit 後）才呼叫
 */

const db = require('../models')

/**
 * @typedef {'login' | 'login.failed' | 'logout' | 'create' | 'update' | 'delete' | 'view' | 'query' | 'export'} AuditAction
 */

/**
 * @typedef {'auth' | 'case' | 'closure' | 'talk' | 'member' | 'event' | 'user' | 'role' | 'room' | 'report' | 'calendar' | 'intake'} AuditResource
 */

/** 畫面顯示用的名稱 */
const ACTION_LABELS = /** @type {const} */ ({
  login: '登入',
  'login.failed': '登入失敗',
  logout: '登出',
  create: '新增',
  update: '修改',
  delete: '刪除',
  view: '查看',
  query: '查詢',
  export: '匯出'
})

const RESOURCE_LABELS = /** @type {const} */ ({
  auth: '帳號',
  case: '個案',
  closure: '結案紀錄',
  talk: '晤談紀錄',
  member: '基本資料',
  event: '行事曆事件',
  user: '使用者',
  role: '角色',
  room: '空間',
  report: '報表',
  calendar: '行事曆',
  intake: '學生預約'
})

/**
 * @typedef {object} AuditInput
 * @property {AuditAction} action
 * @property {AuditResource} resource
 * @property {string | number | null} [resourceId]
 * @property {string} [summary] 說明（不放資料內容）
 * @property {{ id: number, account: string, username: string } | null} [actor] 未指定時取目前登入者
 * @property {string} [account] 沒有登入者時（例如登入失敗）記錄的帳號
 */

/**
 * @param {string | undefined | null} v
 * @param {number} max
 * @returns {string | null}
 */
function clip (v, max) {
  if (v === undefined || v === null || v === '') return null
  return v.length > max ? v.slice(0, max) : v
}

/**
 * 寫一筆操作紀錄（不會丟錯）
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {AuditInput} input
 * @returns {Promise<void>}
 */
async function audit (req, res, input) {
  try {
    /** @type {unknown} */
    const local = res.locals.principal
    const p = input.actor !== undefined
      ? input.actor
      : (local !== null && typeof local === 'object' ? /** @type {{ id: number, account: string, username: string }} */ (local) : null)
    await db.AuditLog.create({
      userId: p?.id ?? null,
      account: clip(p?.account ?? input.account, 50),
      username: clip(p?.username, 50),
      action: input.action,
      resource: input.resource,
      resourceId: input.resourceId === undefined || input.resourceId === null ? null : clip(String(input.resourceId), 50),
      summary: clip(input.summary, 500),
      // IPv4 經由 IPv6 連線時是 ::ffff:1.2.3.4，去掉前綴方便閱讀
      ip: clip(req.ip?.replace(/^::ffff:/, ''), 45),
      userAgent: clip(req.get('user-agent'), 200)
    })
  } catch (err) {
    console.error('[audit] 寫入操作紀錄失敗', err)
  }
}

/**
 * 比較修改前後，回傳有變動的欄位名稱（只看請求中有給的欄位）
 * @param {Record<string, unknown>} before 修改前的資料
 * @param {Record<string, unknown>} body 請求內容
 * @param {Record<string, string>} labels 欄位 → 顯示名稱；沒列的欄位不記錄
 * @returns {string[]}
 */
function changedFields (before, body, labels) {
  /** @type {string[]} */
  const out = []
  for (const [key, label] of Object.entries(labels)) {
    if (!(key in body) || body[key] === undefined) continue
    if (!sameValue(before[key], body[key])) out.push(label)
  }
  return out
}

/**
 * 寬鬆比較（日期、數字字串、陣列與逗號字串視為相同）
 * @param {unknown} a
 * @param {unknown} b
 * @returns {boolean}
 */
function sameValue (a, b) {
  const norm = (/** @type {unknown} */ v) => {
    if (v === null || v === undefined) return ''
    if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : v.toISOString()
    if (Array.isArray(v)) return v.map(String).join(',')
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) {
      const t = Date.parse(v)
      return Number.isNaN(t) ? v : new Date(t).toISOString()
    }
    return String(v)
  }
  return norm(a) === norm(b)
}

/**
 * 「修改：A、B」；沒有變動時回傳「未變更內容」
 * @param {string[]} fields
 * @returns {string}
 */
function changeSummary (fields) {
  return fields.length === 0 ? '未變更內容' : `修改：${fields.join('、')}`
}

module.exports = { audit, changedFields, changeSummary, ACTION_LABELS, RESOURCE_LABELS }
