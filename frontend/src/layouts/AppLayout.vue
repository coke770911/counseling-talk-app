<script setup>
// @ts-check
import { computed, h, ref, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter, RouterLink } from 'vue-router'
import { NLayout, NLayoutSider, NLayoutHeader, NLayoutContent, NMenu, NDropdown, NButton, NIcon, NAvatar, useDialog, useMessage } from 'naive-ui'
import {
  CalendarEvent, Users, Folder, Notes, ChartBar, Settings, Logout, Lock, Palette, ChevronDown
} from '@vicons/tabler'
import { auth, can, canAdmin, logout } from '../auth.js'
import NotificationBell from '../components/NotificationBell.vue'
import PreferencesModal from '../components/PreferencesModal.vue'
import PasswordModal from '../components/PasswordModal.vue'
import AppFooter from '../components/AppFooter.vue'

const route = useRoute()
const router = useRouter()
const dialog = useDialog()
const message = useMessage()

const collapsed = ref(localStorage.getItem('sider-collapsed') === '1')
function onCollapse (/** @type {boolean} */ v) {
  collapsed.value = v
  localStorage.setItem('sider-collapsed', v ? '1' : '0')
}

// 窄螢幕自動收合
const narrow = ref(false)
function onResize () { narrow.value = window.innerWidth < 900 }
onMounted(() => { onResize(); window.addEventListener('resize', onResize) })
onBeforeUnmount(() => window.removeEventListener('resize', onResize))

/** @param {import('vue').Component} icon */
const renderIcon = (icon) => () => h(NIcon, null, { default: () => h(icon) })
/** @param {string} to @param {string} text */
const link = (to, text) => () => h(RouterLink, { to }, { default: () => text })

/** @type {import('vue').ComputedRef<import('naive-ui').MenuOption[]>} */
const menuOptions = computed(() => {
  /** @type {import('naive-ui').MenuOption[]} */
  const reports = [{ key: '/reports/dept', label: link('/reports/dept', '學群系所統計') }]
  if (can('report.full')) {
    reports.push(
      { key: '/reports/talks', label: link('/reports/talks', '晤談紀錄查詢') },
      { key: '/reports/cases', label: link('/reports/cases', '個案紀錄查詢') },
      { key: '/reports/psy-leaves', label: link('/reports/psy-leaves', '心理假查詢') }
    )
  }
  /** @type {import('naive-ui').MenuOption[]} */
  const items = [
    { key: '/calendar', label: link('/calendar', '行事曆'), icon: renderIcon(CalendarEvent) },
    { key: '/members', label: link('/members', '基本資料'), icon: renderIcon(Users) },
    { key: '/cases', label: link('/cases', '個案追蹤'), icon: renderIcon(Folder) },
    { key: '/talks', label: link('/talks', '諮商紀錄'), icon: renderIcon(Notes) },
    { key: 'reports', label: '統計資料', icon: renderIcon(ChartBar), children: reports }
  ]
  if (canAdmin.value) {
    /** @type {import('naive-ui').MenuOption[]} */
    const admin = []
    if (can('user.manage')) {
      admin.push(
        { key: '/admin/users', label: link('/admin/users', '使用者管理') },
        { key: '/admin/roles', label: link('/admin/roles', '角色管理') }
      )
    }
    if (can('room.manage')) admin.push({ key: '/admin/rooms', label: link('/admin/rooms', '空間設定') })
    if (can('audit.view')) admin.push({ key: '/admin/audit-logs', label: link('/admin/audit-logs', '操作紀錄') })
    items.push({ key: 'admin', label: '系統設定', icon: renderIcon(Settings), children: admin })
  }
  return items
})

/** 目前頁面對應的選單項目（子頁面歸到上層） */
const activeKey = computed(() => {
  const p = route.path
  const keys = ['/calendar', '/members', '/cases', '/talks', '/reports/dept', '/reports/talks', '/reports/cases', '/reports/psy-leaves', '/admin/users', '/admin/roles', '/admin/rooms', '/admin/audit-logs']
  return keys.find(k => p === k || p.startsWith(k + '/')) ?? null
})

const showPreferences = ref(false)
const showPassword = ref(false)

const userOptions = [
  { key: 'preferences', label: '個人化設定', icon: renderIcon(Palette) },
  { key: 'password', label: '修改密碼', icon: renderIcon(Lock) },
  { type: 'divider', key: 'd1' },
  { key: 'logout', label: '登出', icon: renderIcon(Logout) }
]

/** @param {string} key */
function onUserMenu (key) {
  if (key === 'preferences') showPreferences.value = true
  else if (key === 'password') showPassword.value = true
  else if (key === 'logout') {
    dialog.warning({
      title: '登出',
      content: '確定要登出嗎？',
      positiveText: '登出',
      negativeText: '取消',
      onPositiveClick: async () => {
        await logout().catch(() => message.error('登出時發生錯誤'))
        await router.replace({ name: 'login' })
      }
    })
  }
}

const initial = computed(() => (auth.user?.username ?? '?').slice(0, 1))
const pageTitle = computed(() => /** @type {string | undefined} */ (route.meta.title) ?? '')
</script>

<template>
  <n-layout has-sider class="shell">
    <n-layout-sider
      bordered
      collapse-mode="width"
      :collapsed-width="68"
      :width="232"
      :collapsed="collapsed || narrow"
      show-trigger="bar"
      :native-scrollbar="false"
      class="sider"
      @update:collapsed="onCollapse"
    >
      <router-link to="/calendar" class="brand" :class="{ mini: collapsed || narrow }">
        <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#5B8C7A" /><path d="M9 14.5c0-3.6 3.1-6.5 7-6.5s7 2.9 7 6.5-3.1 6.5-7 6.5c-.9 0-1.8-.2-2.6-.5L9.5 23l1-3.6C9.6 18.1 9 16.4 9 14.5z" fill="#F7F5F0" /></svg>
        <span v-if="!(collapsed || narrow)">諮商系統</span>
      </router-link>
      <n-menu
        :value="activeKey"
        :options="menuOptions"
        :collapsed="collapsed || narrow"
        :collapsed-width="68"
        :collapsed-icon-size="22"
        :icon-size="20"
        :indent="20"
        :default-expanded-keys="['reports', 'admin']"
        class="menu"
      />
    </n-layout-sider>

    <n-layout class="main" :native-scrollbar="false">
      <n-layout-header class="app-header">
        <div class="title">{{ pageTitle }}</div>
        <div class="actions">
          <notification-bell />
          <n-dropdown trigger="click" :options="userOptions" placement="bottom-end" @select="onUserMenu">
            <n-button quaternary class="user-btn">
              <n-avatar round :size="30" class="avatar">{{ initial }}</n-avatar>
              <span class="user-text">
                <span class="name">{{ auth.user?.username }}</span>
                <span class="role">{{ auth.user?.titleName }}</span>
              </span>
              <n-icon :size="16"><chevron-down /></n-icon>
            </n-button>
          </n-dropdown>
        </div>
      </n-layout-header>
      <n-layout-content class="content">
        <div class="content-inner">
          <router-view />
        </div>
        <app-footer />
      </n-layout-content>
    </n-layout>

    <preferences-modal v-model:show="showPreferences" />
    <password-modal v-model:show="showPassword" />
  </n-layout>
</template>

<style scoped>
.shell { height: calc(100vh - var(--env-banner-h)); }
.sider { z-index: 2; }
.brand {
  display: flex; align-items: center; gap: 10px;
  height: 64px; padding: 0 20px;
  color: var(--c-ink); text-decoration: none;
  font-size: 17px; font-weight: 600; letter-spacing: 0.06em;
}
.brand.mini { justify-content: center; padding: 0; }
.menu { padding: 4px 8px 16px; }
.app-header {
  position: sticky; top: 0; z-index: 1;
  display: flex; align-items: center; justify-content: space-between;
  height: 64px; padding: 0 28px;
  background: rgba(247, 245, 240, 0.9);
  backdrop-filter: blur(6px);
}
.title { font-size: 15px; color: var(--c-ink-muted); letter-spacing: 0.04em; }
.actions { display: flex; align-items: center; gap: 6px; }
.user-btn { height: 44px; padding: 0 8px; }
.avatar { background: var(--c-sage-soft); color: var(--c-sage); font-weight: 600; margin-right: 8px; }
.user-text { display: flex; flex-direction: column; align-items: flex-start; line-height: 1.2; margin-right: 6px; }
.user-text .name { font-size: 14px; color: var(--c-ink); }
.user-text .role { font-size: 12px; color: var(--c-ink-muted); }
.content { background: transparent; }
.content-inner { min-height: calc(100vh - var(--env-banner-h) - 64px - 64px); }
@media (max-width: 768px) {
  .app-header { padding: 0 14px; }
  .user-text { display: none; }
}
</style>
