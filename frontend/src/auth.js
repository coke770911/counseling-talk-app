// @ts-check
/**
 * 目前登入者狀態（全站共用）
 */
import { reactive, computed } from 'vue'
import { api, ApiError } from './api/client.js'

/** 預設角色代碼（新增使用者時的預設值；實際權限以角色設定為準） */
export const ROLE = /** @type {const} */ ({ ADMIN: 1, CASE_MANAGER: 2, COUNSELOR: 3, INTERN: 4 })

/**
 * 權限項目（與後端 lib/access.js 一致）
 * @typedef {'case.create' | 'case.edit' | 'case.delete' | 'case.close' | 'intake.manage' | 'talk.manageAll' | 'event.manageAll' | 'report.full' | 'room.manage' | 'user.manage' | 'audit.view'} Permission
 */
/** @typedef {'all' | 'managed' | 'assigned'} DataScope */

/**
 * @typedef {object} CurrentUser
 * @property {number} id
 * @property {string} account
 * @property {string} username
 * @property {string} titleName
 * @property {number} role 角色 id
 * @property {DataScope} dataScope 資料範圍
 * @property {Permission[]} permissions 權限
 */

export const auth = reactive({
  /** @type {CurrentUser | null} */
  user: null,
  /** 是否已向伺服器確認過登入狀態 */
  checked: false
})

/**
 * 目前登入者是否具備權限（畫面顯示用；後端另有檢查）
 * @param {Permission} perm
 * @returns {boolean}
 */
export function can (perm) {
  return auth.user?.permissions.includes(perm) ?? false
}

/** 是否可進入系統設定（任一管理權限） */
export const canAdmin = computed(() => can('user.manage') || can('room.manage') || can('audit.view'))

/**
 * 向伺服器確認登入狀態（cookie 由瀏覽器自動帶）
 * @returns {Promise<CurrentUser | null>}
 */
export async function loadCurrentUser () {
  try {
    const { data } = await api.get('/auth/me', { skipAuthRedirect: true })
    auth.user = /** @type {CurrentUser} */ (data)
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 401) throw err
    auth.user = null
  } finally {
    auth.checked = true
  }
  return auth.user
}

/**
 * @param {string} account
 * @param {string} password
 * @param {string} captchaId
 * @param {string} captchaCode
 * @returns {Promise<CurrentUser>}
 */
export async function login (account, password, captchaId, captchaCode) {
  const { data } = await api.post('/auth/login', { account, password, captchaId, captchaCode }, { skipAuthRedirect: true })
  auth.user = /** @type {CurrentUser} */ (data)
  auth.checked = true
  return auth.user
}

export async function logout () {
  try {
    await api.post('/auth/logout', undefined, { skipAuthRedirect: true })
  } finally {
    auth.user = null
  }
}
