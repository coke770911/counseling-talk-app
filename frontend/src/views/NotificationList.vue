<script setup>
// @ts-check
import { ref, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { NCard, NButton, NEmpty, NPagination, NSpin, NRadioGroup, NRadioButton, useMessage } from 'naive-ui'
import { fetchNotifications, markRead, markAllRead, TYPE_META, relativeTime, unreadCount } from '../composables/notifications.js'
import { errorMessage } from '../api/client.js'

const router = useRouter()
const message = useMessage()

const filter = ref(/** @type {'all' | 'unread'} */ ('all'))
const page = ref(1)
const pageSize = 20
const total = ref(0)
const loading = ref(false)
/** @type {import('vue').Ref<import('../composables/notifications.js').AppNotification[]>} */
const items = ref([])

async function load () {
  loading.value = true
  try {
    const r = await fetchNotifications({ unreadOnly: filter.value === 'unread', page: page.value, pageSize })
    items.value = r.items
    total.value = r.total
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
</script>

<template>
  <div class="page" style="max-width: 880px">
    <div class="page-head">
      <div>
        <h1>通知</h1>
        <div class="sub">通知保留 90 天</div>
      </div>
      <n-button :disabled="unreadCount === 0 || marking" @click="readAll">全部標為已讀</n-button>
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
        <button v-for="n in items" :key="n.id" type="button" class="item" :class="{ unread: n.readAt === null }" @click="open(n)">
          <span class="badge" :style="{ color: TYPE_META[n.type]?.color, borderColor: TYPE_META[n.type]?.color }">{{ TYPE_META[n.type]?.label ?? '通知' }}</span>
          <span class="text">
            <span class="title">{{ n.title }}</span>
            <span v-if="n.body" class="body">{{ n.body }}</span>
          </span>
          <span class="time">{{ relativeTime(n.createdAt) }}</span>
        </button>
      </n-spin>
      <div v-if="total > pageSize" class="pager">
        <n-pagination v-model:page="page" :page-size="pageSize" :item-count="total" />
      </div>
    </n-card>
  </div>
</template>

<style scoped>
.bar { padding: 14px 20px; border-bottom: 1px solid var(--c-line); }
.item {
  display: grid; grid-template-columns: auto 1fr auto; gap: 14px; align-items: start;
  width: 100%; padding: 16px 20px; border: 0; border-bottom: 1px solid #F1EEE8;
  background: transparent; text-align: left; font: inherit; color: inherit; cursor: pointer;
}
.item:hover { background: #F6F9F7; }
.item.unread { background: #FBFCFA; }
.item.unread .title { font-weight: 600; color: var(--c-ink); }
.badge { font-size: 12px; border: 1px solid; border-radius: 999px; padding: 1px 10px; white-space: nowrap; margin-top: 2px; }
.text { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.title { color: var(--c-ink-soft); }
.body { font-size: 14px; color: var(--c-ink-muted); }
.time { font-size: 13px; color: var(--c-ink-muted); white-space: nowrap; }
.pager { display: flex; justify-content: center; padding: 16px; }
</style>
