<script setup>
// @ts-check
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { NPopover, NBadge, NButton, NIcon, NSpin, NEmpty, NScrollbar, useMessage } from 'naive-ui'
import { Bell, Checks, X } from '@vicons/tabler'
import {
  unreadCount, startPolling, stopPolling, fetchNotifications, markRead, markAllRead, clearNotification, TYPE_META, relativeTime
} from '../composables/notifications.js'
import { errorMessage } from '../api/client.js'

const router = useRouter()
const message = useMessage()
const open = ref(false)
const loading = ref(false)
/** @type {import('vue').Ref<import('../composables/notifications.js').AppNotification[]>} */
const items = ref([])

onMounted(startPolling)
onBeforeUnmount(stopPolling)

async function load () {
  loading.value = true
  try {
    items.value = (await fetchNotifications({ pageSize: 8 })).items
  } catch {
    items.value = []
  } finally {
    loading.value = false
  }
}

/** @param {boolean} v */
function onShow (v) {
  open.value = v
  if (v) void load()
}

/** @param {import('../composables/notifications.js').AppNotification} n */
async function onClick (n) {
  open.value = false
  if (n.readAt === null) {
    n.readAt = new Date().toISOString()
    await markRead(n.id).catch(() => {})
  }
  if (n.link) await router.push(n.link)
}

const marking = ref(false)
async function onReadAll () {
  if (marking.value) return
  marking.value = true
  try {
    await markAllRead()
    items.value = items.value.map(n => ({ ...n, readAt: n.readAt ?? new Date().toISOString() }))
  } finally {
    marking.value = false
  }
}

/** 正在清除的通知 id，避免重複送出 @type {import('vue').Ref<number | null>} */
const clearing = ref(null)
/** @param {import('../composables/notifications.js').AppNotification} n */
async function onClear (n) {
  if (clearing.value !== null) return
  clearing.value = n.id
  try {
    await clearNotification(n.id)
    items.value = (await fetchNotifications({ pageSize: 8 })).items
  } catch (err) {
    message.error(errorMessage(err, '無法清除通知'))
  } finally {
    clearing.value = null
  }
}

function goAll () {
  open.value = false
  void router.push('/notifications')
}
</script>

<template>
  <n-popover trigger="click" placement="bottom-end" :show="open" :show-arrow="false" style="padding: 0" @update:show="onShow">
    <template #trigger>
      <n-button quaternary circle :aria-label="`通知，${unreadCount} 則未讀`">
        <n-badge :value="unreadCount" :max="99" :show="unreadCount > 0" :offset="[2, -2]">
          <n-icon :size="22"><bell /></n-icon>
        </n-badge>
      </n-button>
    </template>
    <div class="panel">
      <div class="head">
        <strong>通知</strong>
        <n-button text size="small" type="primary" :disabled="unreadCount === 0 || marking" @click="onReadAll">
          <template #icon><n-icon><checks /></n-icon></template>
          全部標為已讀
        </n-button>
      </div>
      <n-spin :show="loading">
        <n-scrollbar style="max-height: 420px">
          <n-empty v-if="!loading && items.length === 0" description="目前沒有通知" class="empty" />
          <div v-for="n in items" :key="n.id" class="line">
          <button type="button" class="item" :class="{ unread: n.readAt === null }" @click="onClick(n)">
            <span class="dot" :style="{ background: TYPE_META[n.type]?.color ?? '#8A958F' }" />
            <span class="text">
              <span class="row">
                <span class="tag">{{ TYPE_META[n.type]?.label ?? '通知' }}</span>
                <span class="time">{{ relativeTime(n.createdAt) }}</span>
              </span>
              <span class="title">{{ n.title }}</span>
              <span v-if="n.body" class="body">{{ n.body }}</span>
            </span>
          </button>
          <button v-if="n.readAt !== null" type="button" class="clear" title="清除" :aria-label="`清除通知：${n.title}`" :disabled="clearing !== null" @click="onClear(n)">
            <n-icon :size="16"><x /></n-icon>
          </button>
          </div>
        </n-scrollbar>
      </n-spin>
      <div class="foot">
        <n-button text type="primary" @click="goAll">查看全部通知</n-button>
      </div>
    </div>
  </n-popover>
</template>

<style scoped>
.panel { width: min(380px, 92vw); }
.head { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px 10px; border-bottom: 1px solid var(--c-line); }
.empty { padding: 36px 0; }
.line { display: flex; align-items: stretch; border-bottom: 1px solid #F1EEE8; }
.clear {
  flex: none; width: 40px; border: 0; background: transparent; cursor: pointer;
  color: var(--c-ink-muted); display: grid; place-items: center;
}
.clear:hover { background: #F6F9F7; color: var(--c-ink); }
.clear:focus-visible { outline: 2px solid var(--c-sage); outline-offset: -2px; }
.clear:disabled { cursor: default; opacity: 0.5; }
.item {
  display: flex; gap: 12px; flex: 1; min-width: 0; text-align: left;
  padding: 12px 16px; border: 0; background: transparent; cursor: pointer;
  font: inherit; color: inherit;
}
.item:hover { background: #F6F9F7; }
.item:focus-visible { outline: 2px solid var(--c-sage); outline-offset: -2px; }
.dot { flex: none; width: 8px; height: 8px; border-radius: 50%; margin-top: 8px; opacity: 0.35; }
.item.unread .dot { opacity: 1; }
.text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.row { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--c-ink-muted); }
.title { font-size: 14px; color: var(--c-ink-soft); }
.item.unread .title { color: var(--c-ink); font-weight: 600; }
.body { font-size: 13px; color: var(--c-ink-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.foot { padding: 10px 16px; text-align: center; }
</style>
