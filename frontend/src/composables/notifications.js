// @ts-check
/**
 * 站內通知：未讀數量（全站共用，定時更新）與已讀操作
 */
import { ref } from 'vue'
import { api } from '../api/client.js'

/**
 * @typedef {'case.assigned' | 'event.scheduled' | 'event.changed' | 'event.cancelled' | 'talk.overdue' | 'talk.today' | 'case.closed' | 'intake.requested'} NotificationType
 */

/**
 * @typedef {object} AppNotification
 * @property {number} id
 * @property {NotificationType} type
 * @property {string} title
 * @property {string} body
 * @property {string | null} link 站內路徑，例如 /cases
 * @property {string | null} readAt
 * @property {string} createdAt
 */

/** 未讀數量 */
export const unreadCount = ref(0)

/** @type {ReturnType<typeof setInterval> | null} */
let timer = null

export async function refreshUnread () {
  try {
    const { data } = await api.get('/me/notifications/unread-count')
    unreadCount.value = /** @type {{ count: number }} */ (data).count
  } catch {
    // 通知失敗不影響主要操作；401 由全域處理導回登入
  }
}

/** 開始定時更新（每 60 秒，以及視窗重新取得焦點時） */
export function startPolling () {
  stopPolling()
  void refreshUnread()
  timer = setInterval(() => { if (document.visibilityState === 'visible') void refreshUnread() }, 60_000)
  window.addEventListener('focus', refreshUnread)
}

export function stopPolling () {
  if (timer !== null) clearInterval(timer)
  timer = null
  window.removeEventListener('focus', refreshUnread)
}

/**
 * @param {{ unreadOnly?: boolean, page?: number, pageSize?: number }} [q]
 * @returns {Promise<{ items: AppNotification[], total: number, unread: number, read: number }>}
 */
export async function fetchNotifications (q = {}) {
  const { data, meta } = await api.get('/me/notifications', {
    params: { unreadOnly: q.unreadOnly ? 'true' : undefined, page: q.page ?? 1, pageSize: q.pageSize ?? 20 }
  })
  const m = /** @type {{ total?: number, unread?: number, read?: number } | undefined} */ (meta)
  unreadCount.value = m?.unread ?? unreadCount.value
  return { items: /** @type {AppNotification[]} */ (data), total: m?.total ?? 0, unread: m?.unread ?? 0, read: m?.read ?? 0 }
}

/** @param {number} id */
export async function markRead (id) {
  await api.post(`/me/notifications/${id}/read`)
  await refreshUnread()
}

export async function markAllRead () {
  await api.post('/me/notifications/read-all')
  unreadCount.value = 0
}

/** 清除單筆已讀通知 @param {number} id */
export async function clearNotification (id) {
  await api.del(`/me/notifications/${id}`)
}

/** 清除全部已讀通知（未讀的保留） */
export async function clearRead () {
  await api.del('/me/notifications/read')
}

/** 通知種類的顯示文字與顏色 @type {Record<NotificationType, { label: string, color: string }>} */
export const TYPE_META = {
  'case.assigned': { label: '個案指派', color: '#5B8C7A' },
  'event.scheduled': { label: '新增排程', color: '#5A7FA6' },
  'event.changed': { label: '排程異動', color: '#C98B3C' },
  'event.cancelled': { label: '排程取消', color: '#C2554B' },
  'talk.overdue': { label: '紀錄待填', color: '#C98B3C' },
  'talk.today': { label: '今日晤談', color: '#5B8C7A' },
  'case.closed': { label: '個案結案', color: '#8A958F' },
  'intake.requested': { label: '學生預約', color: '#5A7FA6' }
}

/**
 * 相對時間（剛剛、5 分鐘前、昨天 14:30、12/3）
 * @param {string} iso
 * @returns {string}
 */
export function relativeTime (iso) {
  const t = new Date(iso)
  const diff = (Date.now() - t.getTime()) / 1000
  if (diff < 60) return '剛剛'
  if (diff < 3600) return `${Math.floor(diff / 60)} 分鐘前`
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小時前`
  const hm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`
  if (diff < 172800) return `昨天 ${hm}`
  return `${t.getMonth() + 1}/${t.getDate()} ${hm}`
}
