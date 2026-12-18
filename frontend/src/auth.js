// @ts-check
/**
 * 目前登入者狀態（全站共用）
 */
import { reactive, computed } from 'vue'
import { api, ApiError } from './api/client.js'

/** 角色代碼（與後端 lib/roles.js 一致） */
export const ROLE = /** @type {const} */ ({ ADMIN: 1, CASE_MANAGER: 2, COUNSELOR: 3, INTERN: 4 })

/**
 * @typedef {object} CurrentUser
 * @property {number} id
 * @property {string} account
 * @property {string} username
 * @property {string} titleName
 * @property {number} role
 */

export const auth = reactive({
  /** @type {CurrentUser | null} */
  user: null,
  /** 是否已向伺服器確認過登入狀態 */
  checked: false
})

export const isAdmin = computed(() => auth.user?.role === ROLE.ADMIN)
export const isManager = computed(() => auth.user?.role === ROLE.ADMIN || auth.user?.role === ROLE.CASE_MANAGER)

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
