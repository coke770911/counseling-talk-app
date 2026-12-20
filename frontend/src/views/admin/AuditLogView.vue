<script setup>
// @ts-check
import { ref, h, computed, onMounted } from 'vue'
import { NCard, NButton, NDataTable, NDatePicker, NSelect, NInput, NIcon, NTag, useMessage } from 'naive-ui'
import { Search } from '@vicons/tabler'
import { api, errorMessage } from '../../api/client.js'
import { lookups } from '../../composables/lookups.js'
import { formatDateTime, tsToDateParam } from '../../utils/format.js'

/**
 * @typedef {object} AuditRow
 * @property {number} id
 * @property {string | null} account
 * @property {string | null} username
 * @property {string} action
 * @property {string} resource
 * @property {string | null} resourceId
 * @property {string | null} summary
 * @property {string | null} ip
 * @property {string} createdAt
 */

const message = useMessage()
const DAY = 86_400_000

/** @type {import('vue').Ref<Record<string, string>>} */
const actionLabels = ref({})
/** @type {import('vue').Ref<Record<string, string>>} */
const resourceLabels = ref({})
/** @type {import('vue').Ref<{ label: string, value: string }[]>} */
const staffOptions = ref([])

// 查詢條件（預設最近 7 天）
const now = Date.now()
/** @type {import('vue').Ref<[number, number] | null>} */
const range = ref([now - 6 * DAY, now])
/** @type {import('vue').Ref<string | null>} */
const account = ref(null)
/** @type {import('vue').Ref<string | null>} */
const action = ref(null)
/** @type {import('vue').Ref<string | null>} */
const resource = ref(null)
const keyword = ref('')

/** @type {import('vue').Ref<AuditRow[]>} */
const rows = ref([])
const loading = ref(false)
const page = ref(1)
const pageSize = ref(50)
const total = ref(0)

const actionOptions = computed(() => Object.entries(actionLabels.value).map(([value, label]) => ({ label, value })))
const resourceOptions = computed(() => Object.entries(resourceLabels.value).map(([value, label]) => ({ label, value })))

/** @returns {Record<string, string | number>} */
function buildParams () {
  /** @type {Record<string, string | number>} */
  const p = { page: page.value, pageSize: pageSize.value }
  if (range.value !== null) {
    p.from = tsToDateParam(range.value[0])
    p.to = tsToDateParam(range.value[1])
  }
  if (account.value !== null) p.account = account.value
  if (action.value !== null) p.action = action.value
  if (resource.value !== null) p.resource = resource.value
  if (keyword.value.trim() !== '') p.q = keyword.value.trim()
  return p
}

async function load () {
  loading.value = true
  try {
    const { data, meta } = await api.get('/audit-logs', { params: buildParams() })
    rows.value = /** @type {AuditRow[]} */ (data ?? [])
    total.value = typeof meta?.total === 'number' ? meta.total : rows.value.length
  } catch (err) {
    message.error(errorMessage(err, '無法讀取操作紀錄'))
  } finally {
    loading.value = false
  }
}

/** 查詢（Enter 由 form submit 處理） */
async function onSubmit () {
  if (loading.value) return
  page.value = 1
  await load()
}

/** @param {number} p */
function onPage (p) {
  page.value = p
  void load()
}

/** @param {number} s */
function onPageSize (s) {
  pageSize.value = s
  page.value = 1
  void load()
}

onMounted(async () => {
  try {
    const [meta, staff] = await Promise.all([api.get('/audit-logs/meta'), lookups.staff()])
    const m = /** @type {{ actions: Record<string, string>, resources: Record<string, string> }} */ (meta.data)
    actionLabels.value = m.actions
    resourceLabels.value = m.resources
    staffOptions.value = staff.map(s => ({ label: `${s.username}（${s.account}）`, value: s.account }))
  } catch (err) {
    message.error(errorMessage(err, '無法讀取查詢選項'))
  }
  await load()
})

/** @type {Record<string, 'default' | 'success' | 'info' | 'warning' | 'error'>} */
const ACTION_TYPES = {
  login: 'success', 'login.failed': 'error', logout: 'default',
  create: 'info', update: 'warning', delete: 'error',
  view: 'default', query: 'default', export: 'info'
}

/** @type {import('naive-ui').DataTableColumns<AuditRow>} */
const columns = [
  { title: '時間', key: 'createdAt', width: 170, render: (r) => formatDateTime(r.createdAt) },
  {
    title: '使用者', key: 'account', width: 160,
    render: (r) => r.username === null ? (r.account ?? '—') : `${r.username}（${r.account ?? ''}）`
  },
  {
    title: '動作', key: 'action', width: 100,
    render: (r) => h(NTag, { size: 'small', bordered: false, type: ACTION_TYPES[r.action] ?? 'default' }, { default: () => actionLabels.value[r.action] ?? r.action })
  },
  {
    title: '對象', key: 'resource', width: 150,
    render: (r) => {
      const name = resourceLabels.value[r.resource] ?? r.resource
      return r.resourceId === null ? name : `${name} #${r.resourceId}`
    }
  },
  { title: '說明', key: 'summary', minWidth: 260, render: (r) => r.summary ?? '' },
  { title: 'IP', key: 'ip', width: 140, render: (r) => h('span', { class: 'muted' }, r.ip ?? '') }
]

const pagination = computed(() => ({
  page: page.value,
  pageSize: pageSize.value,
  itemCount: total.value,
  showSizePicker: true,
  pageSizes: [50, 100, 200],
  prefix: () => `共 ${total.value} 筆`
}))
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1>操作紀錄</h1>
        <div class="sub">記錄登入登出、資料異動、系統設定、查看個案資料與匯出；修改只記欄位名稱，保留 3 年</div>
      </div>
    </div>

    <n-card class="card-soft" :bordered="false" :content-style="{ padding: '8px 8px 16px' }">
      <form class="toolbar" @submit.prevent="onSubmit">
        <n-date-picker v-model:value="range" type="daterange" clearable style="width: 260px" />
        <n-select v-model:value="account" :options="staffOptions" placeholder="使用者" filterable clearable style="width: 200px" />
        <n-select v-model:value="action" :options="actionOptions" placeholder="動作" clearable style="width: 120px" />
        <n-select v-model:value="resource" :options="resourceOptions" placeholder="對象" clearable style="width: 140px" />
        <n-input v-model:value="keyword" placeholder="搜尋說明、帳號、姓名" clearable style="width: 220px" />
        <n-button type="primary" attr-type="submit" :loading="loading" :disabled="loading">
          <template #icon><n-icon><search /></n-icon></template>
          查詢
        </n-button>
      </form>

      <n-data-table
        remote
        :columns="columns"
        :data="rows"
        :loading="loading"
        :bordered="false"
        :row-key="(r) => r.id"
        :pagination="pagination"
        :scroll-x="980"
        @update:page="onPage"
        @update:page-size="onPageSize"
      />
    </n-card>
  </div>
</template>

<style scoped>
.toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 8px 8px 12px; }
</style>
