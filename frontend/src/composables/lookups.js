// @ts-check
/**
 * 參考資料（燈號、處理方式、身分、來源、主題、結案項目、人員），整個分頁共用快取
 */
import { api } from '../api/client.js'

/** @typedef {{ id: number, content: string, colorValue?: string | null }} RefItem */
/** @typedef {{ id: number, content: string, parentId: number | null }} ThemeItem */
/**
 * @typedef {object} StaffItem
 * @property {number} id
 * @property {string} account
 * @property {string} username
 * @property {string | null} color
 * @property {string | null} textColor
 * @property {{ id: number, titleName: string } | null} UserAuth
 */

/** @type {Map<string, Promise<unknown>>} */
const cache = new Map()

/**
 * @template T
 * @param {string} path
 * @returns {Promise<T>}
 */
function cached (path) {
  let p = cache.get(path)
  if (p === undefined) {
    p = api.get(`/lookups/${path}`).then(r => r.data)
    p.catch(() => cache.delete(path))
    cache.set(path, p)
  }
  return /** @type {Promise<T>} */ (p)
}

export const lookups = {
  /** @returns {Promise<RefItem[]>} */ levels: () => cached('levels'),
  /** @returns {Promise<RefItem[]>} */ processes: () => cached('processes'),
  /** @returns {Promise<RefItem[]>} */ identities: () => cached('identities'),
  /** @returns {Promise<RefItem[]>} */ sources: () => cached('sources'),
  /** @returns {Promise<RefItem[]>} */ closeItems: () => cached('close-items'),
  /** @returns {Promise<ThemeItem[]>} */ themes: () => cached('themes'),
  /** 人員名單會變動，不快取 @returns {Promise<StaffItem[]>} */
  staff: () => api.get('/lookups/staff').then(r => /** @type {StaffItem[]} */ (r.data))
}

/**
 * 轉成 Naive UI 下拉選項
 * @param {RefItem[]} items
 * @returns {{ label: string, value: number }[]}
 */
export function toOptions (items) {
  return items.map(i => ({ label: i.content, value: i.id }))
}
