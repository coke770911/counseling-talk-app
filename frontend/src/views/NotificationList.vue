<script setup>
// @ts-check
import { ref, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { NCard, NButton, NEmpty, NPagination, NSpin, NRadioGroup, NRadioButton, NPopconfirm, NIcon, useMessage } from 'naive-ui'
import { X } from '@vicons/tabler'
import { fetchNotifications, markRead, markAllRead, clearNotification, clearRead, TYPE_META, relativeTime, unreadCount } from '../composables/notifications.js'
import { errorMessage } from '../api/client.js'

const router = useRouter()
const message = useMessage()

const filter = ref(/** @type {'all' | 'unread'} */ ('all'))
const page = ref(1)
const pageSize = 20
const total = ref(0)
/** 已讀（可清除）的數量 */
const readCount = ref(0)
const loading = ref(false)
/** @type {import('vue').Ref<import('../composables/notifications.js').AppNotification[]>} */
const items = ref([])

async function load () {
  loading.value = true
  try {
    const r = await fetchNotifications({ unreadOnly: filter.value === 'unread', page: page.value, pageSize })
    items.value = r.items
    total.value = r.total
    readCount.value = r.read
  } catch (err) {
    message.error(errorMessage(err, '無法讀取通知'))
  } finally {
    loading.value = false
  }
}

onMounted(load)
watch(filter, () => { page.value = 1; void load() })
watch(page, load)

/** @param {import('../composables/notifications.js').AppNotification} n */
async function open (n) {
  if (n.readAt === null) {
    n.readAt = new Date().toISOString()
    readCount.value += 1
    await markRead(n.id).catch(() => {})
  }
  if (n.link) await router.push(n.link)
}

const marking = ref(false)
async function readAll () {
  if (marking.value) return
  marking.value = true
  try {
    await markAllRead()
    await load()
  } catch (err) {
    message.error(errorMessage(err))
  } finally {
    marking.value = false
  }
}

const clearing = ref(false)
/**
 * 清除後重新讀取；目前頁已沒有資料時退回第一頁
 * @param {() => Promise<void>} action
 */
async function runClear (action) {
  if (clearing.value) return
  clearing.value = true
  try {
    await action()
    await load()
    if (items.value.length === 0 && page.value > 1) page.value = 1
  } catch (err) {
    message.error(errorMessage(err, '無法清除通知'))
  } finally {
    clearing.value = false
  }
}
</script>

<template>
  <div class="page" style="max-width: 880px">
    <div class="page-head">
      <div>
        <h1>通知</h1>
        <div class="sub">通知保留 90 天</div>
      </div>
      <div class="actions">
        <n-button :disabled="unreadCount === 0 || marking" @click="readAll">全部標為已讀</n-button>
        <n-popconfirm positive-text="清除" negative-text="取消" @positive-click="runClear(clearRead)">
          <template #trigger>
            <n-button :disabled="readCount === 0 || clearing">清除已讀</n-button>
          </template>
          確定清除 {{ readCount }} 則已讀通知？清除後無法復原，未讀的會保留。
        </n-popconfirm>
      </div>
    </div>
    <n-card class="card-soft" :content-style="{ padding: 0 }">
      <div class="bar">
        <n-radio-group v-model:value="filter" size="small">
          <n-radio-button value="all">全部</n-radio-button>
          <n-radio-button value="unread">未讀</n-radio-button>
        </n-radio-group>
      </div>
      <n-spin :show="loading">
        <n-empty v-if="!loading && items.length === 0" description="沒有通知" style="padding: 56px 0" />
        <div v-for="n in items" :key="n.id" class="line" :class="{ unread: n.readAt === null }">
        <button type="button" class="item" @click="open(n)">
          <span class="badge" :style="{ color: TYPE_META[n.type]?.color, borderColor: TYPE_META[n.type]?.color }">{{ TYPE_META[n.type]?.label ?? '通知' }}</span>
          <span class="text">
            <span class="title">{{ n.title }}</span>
            <span v-if="n.body" class="body">{{ n.body }}</span>
          </span>
          <span class="time">{{ relativeTime(n.createdAt) }}</span>
        </button>
        <button v-if="n.readAt !== null" type="button" class="clear" title="清除" :aria-label="`清除通知：${n.title}`" :disabled="clearing" @click="runClear(() => clearNotification(n.id))">
          <n-icon :size="18"><x /></n-icon>
        </button>
        <span v-else class="clear" aria-hidden="true" />
        </div>
      </n-spin>
      <div v-if="total > pageSize" class="pager">
        <n-pagination v-model:page="page" :page-size="pageSize" :item-count="total" />
      </div>
    </n-card>
  </div>
</template>

<style scoped>
.bar { padding: 14px 20px; border-bottom: 1px solid var(--c-line); }
.actions { display: flex; gap: 8px; flex-wrap: wrap; }
.line { display: flex; border-bottom: 1px solid #F1EEE8; }
.clear {
  flex: none; width: 48px; border: 0; background: transparent;
  color: var(--c-ink-muted); display: grid; place-items: center;
}
button.clear { cursor: pointer; }
button.clear:hover { background: #F6F9F7; color: var(--c-ink); }
button.clear:focus-visible { outline: 2px solid var(--c-sage); outline-offset: -2px; }
button.clear:disabled { cursor: default; opacity: 0.5; }
.item {
  flex: 1; min-width: 0;
  display: grid; grid-template-columns: auto 1fr auto; gap: 14px; align-items: start;
  padding: 16px 0 16px 20px; border: 0;
  background: transparent; text-align: left; font: inherit; color: inherit; cursor: pointer;
}
.item:hover { background: #F6F9F7; }
.line.unread { background: #FBFCFA; }
.line.unread .title { font-weight: 600; color: var(--c-ink); }
.badge { font-size: 12px; border: 1px solid; border-radius: 999px; padding: 1px 10px; white-space: nowrap; margin-top: 2px; }
.text { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.title { color: var(--c-ink-soft); }
.body { font-size: 14px; color: var(--c-ink-muted); }
.time { font-size: 13px; color: var(--c-ink-muted); white-space: nowrap; }
.pager { display: flex; justify-content: center; padding: 16px; }
</style>
