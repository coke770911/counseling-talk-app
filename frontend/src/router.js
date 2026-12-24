// @ts-check
import { createRouter, createWebHistory } from 'vue-router'
import { auth, loadCurrentUser, can } from './auth.js'
import { onUnauthorized } from './api/client.js'
import { titlePrefix } from './environment.js'

/**
 * meta.public：不需登入；meta.perm：需要的權限；meta.title：頁面標題
 * @type {import('vue-router').RouteRecordRaw[]}
 */
const routes = [
  { path: '/', redirect: '/calendar' },
  { path: '/login', name: 'login', component: () => import('./views/LoginView.vue'), meta: { public: true, title: '登入' } },
  {
    path: '/',
    component: () => import('./layouts/AppLayout.vue'),
    children: [
      { path: 'calendar', name: 'calendar', component: () => import('./views/calendar/CalendarView.vue'), meta: { title: '行事曆' } },
      { path: 'members', name: 'members', component: () => import('./views/members/MemberList.vue'), meta: { title: '基本資料' } },
      { path: 'members/:uid', name: 'member', component: () => import('./views/members/MemberDetail.vue'), meta: { title: '基本資料' } },
      { path: 'cases', name: 'cases', component: () => import('./views/cases/CaseList.vue'), meta: { title: '個案追蹤' } },
      { path: 'cases/:id/closure', name: 'closure', component: () => import('./views/cases/ClosureView.vue'), meta: { title: '結案紀錄' } },
      { path: 'talks', name: 'talks', component: () => import('./views/talks/TalkList.vue'), meta: { title: '諮商紀錄' } },
      { path: 'talks/:id', name: 'talk', component: () => import('./views/talks/TalkView.vue'), meta: { title: '晤談紀錄' } },
      { path: 'reports/dept', name: 'report-dept', component: () => import('./views/reports/DeptReport.vue'), meta: { title: '學群系所統計' } },
      { path: 'reports/talks', name: 'report-talks', component: () => import('./views/reports/TalkReport.vue'), meta: { title: '晤談紀錄查詢', perm: 'report.full' } },
      { path: 'reports/cases', name: 'report-cases', component: () => import('./views/reports/CaseReport.vue'), meta: { title: '個案紀錄查詢', perm: 'report.full' } },
      { path: 'reports/psy-leaves', name: 'report-psy-leaves', component: () => import('./views/reports/PsyLeaveReport.vue'), meta: { title: '心理假查詢', perm: 'report.full' } },
      { path: 'admin/users', name: 'admin-users', component: () => import('./views/admin/UserAdmin.vue'), meta: { title: '使用者管理', perm: 'user.manage' } },
      { path: 'admin/roles', name: 'admin-roles', component: () => import('./views/admin/RoleAdmin.vue'), meta: { title: '角色管理', perm: 'user.manage' } },
      { path: 'admin/audit-logs', name: 'admin-audit-logs', component: () => import('./views/admin/AuditLogView.vue'), meta: { title: '操作紀錄', perm: 'audit.view' } },
      { path: 'admin/rooms', name: 'admin-rooms', component: () => import('./views/admin/RoomAdmin.vue'), meta: { title: '空間設定', perm: 'room.manage' } },
      { path: 'notifications', name: 'notifications', component: () => import('./views/NotificationList.vue'), meta: { title: '通知' } }
    ]
  },
  { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('./views/NotFound.vue'), meta: { public: true, title: '找不到頁面' } }
]

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 })
})

router.beforeEach(async (to) => {
  if (!auth.checked) {
    try { await loadCurrentUser() } catch { /* 伺服器暫時無法連線：當作未登入 */ }
  }
  if (to.meta.public) {
    if (to.name === 'login' && auth.user) return { path: '/calendar' }
    return true
  }
  if (!auth.user) return { name: 'login', query: { redirect: to.fullPath } }
  const perm = /** @type {import('./auth.js').Permission | undefined} */ (to.meta.perm)
  if (perm !== undefined && !can(perm)) return { path: '/calendar' }
  return true
})

router.afterEach((to) => {
  const title = /** @type {string | undefined} */ (to.meta.title)
  document.title = titlePrefix + (title ? `${title}｜諮商系統` : '諮商系統')
})

// 任何 API 回 401（登入逾時）→ 導回登入頁並記住原頁面
onUnauthorized(() => {
  auth.user = null
  const current = router.currentRoute.value
  if (current.name !== 'login') router.replace({ name: 'login', query: { redirect: current.fullPath } })
})
