<script setup>
// @ts-check
/**
 * 諮商紀錄清單：/talks
 * - 一般模式：GET /talk-records（q 比對學號或姓名，伺服器端分頁）
 * - ?caseId=：只列出該個案的紀錄（GET /cases/:caseId/talk-records，前端分頁），並可新增紀錄
 */
import { ref, computed, h, watch } from 'vue'
import { useRoute, useRouter, RouterLink } from 'vue-router'
import { NCard, NButton, NDataTable, NForm, NInput, NIcon, NAlert, NTag, useMessage } from 'naive-ui'
import { Search, Plus, ArrowLeft } from '@vicons/tabler'
import { api, errorMessage } from '../../api/client.js'
import { formatDateTime } from '../../utils/format.js'
import LevelBadge from './LevelBadge.vue'
import { deptFull } from './types.js'

/** @typedef {import('./types.js').TalkRecord} TalkRecord */
/** @typedef {import('../cases/types.js').CaseRow} CaseRow */

const route = useRoute()
const router = useRouter()
const message = useMessage()

/** 目前篩選的個案 id；沒有則為 null */
const caseId = computed(() => {
  const v = Number(route.query.caseId)
  return Number.isInteger(v) && v > 0 ? v : null
})

/** @type {import('vue').Ref<TalkRecord[]>} */
const rows = ref([])
/** @type {import('vue').Ref<CaseRow | null>} */
const caseInfo = ref(null)
const loading = ref(false)
const loadError = ref('')
const keyword = ref('')
/** 已套用的搜尋字（按下搜尋才會變動） */
const appliedKeyword = ref('')

const pagination = ref({
  page: 1,
  pageSize: 20,
  itemCount: 0,
  showSizePicker: true,
  pageSizes: [10, 20, 50, 100],
  /** @param {{ itemCount?: number }} info */
  prefix: (info) => `共 ${info.itemCount ?? 0} 筆`
})

/** 讀取一般清單（伺服器端分頁） */
async function loadAll () {
  const { data, meta } = await api.get('/talk-records', {
    params: {
      q: appliedKeyword.value === '' ? undefined : appliedKeyword.value,
      page: pagination.value.page,
      pageSize: pagination.value.pageSize
    }
  })
  rows.value = /** @type {TalkRecord[]} */ (data)
  pagination.value.itemCount = typeof meta?.total === 'number' ? meta.total : rows.value.length
}

/**
 * 讀取某個案的紀錄
 * @param {number} id
 */
async function loadByCase (id) {
  const [list, c] = await Promise.all([
    api.get(`/cases/${id}/talk-records`),
    api.get(`/cases/${id}`)
  ])
  rows.value = /** @type {TalkRecord[]} */ (list.data)
  caseInfo.value = /** @type {CaseRow} */ (c.data)
  pagination.value.itemCount = rows.value.length
}

async function load () {
  if (loading.value) return
  loading.value = true
  loadError.value = ''
  try {
    if (caseId.value === null) {
      caseInfo.value = null
      await loadAll()
    } else {
      await loadByCase(caseId.value)
    }
  } catch (err) {
    rows.value = []
    loadError.value = errorMessage(err, '無法讀取晤談紀錄')
  } finally {
    loading.value = false
  }
}

// 切換 ?caseId= 時重新讀取
watch(caseId, () => {
  pagination.value.page = 1
  void load()
}, { immediate: true })

/** 搜尋（Enter 只由 form submit 觸發） */
function onSearch () {
  if (loading.value) return
  appliedKeyword.value = keyword.value.trim()
  pagination.value.page = 1
  void load()
}

/** @param {number} page */
function onPage (page) {
  pagination.value.page = page
  if (caseId.value === null) void load()
}

/** @param {number} size */
function onPageSize (size) {
  pagination.value.pageSize = size
  pagination.value.page = 1
  if (caseId.value === null) void load()
}

function clearCaseFilter () {
  void router.push({ path: '/talks' })
}

function createForCase () {
  if (caseId.value === null) return
  if (caseInfo.value?.isClose) {
    message.warning('個案已結案，無法新增晤談紀錄')
    return
  }
  void router.push({ path: '/talks/new', query: { caseId: String(caseId.value) } })
}

/** @type {import('naive-ui').DataTableColumns<TalkRecord>} */
const columns = [
  {
    title: '#', key: 'no', width: 56, align: 'center',
    render: (_r, i) => h('span', { class: 'muted' }, String((caseId.value === null ? (pagination.value.page - 1) * pagination.value.pageSize : 0) + i + 1))
  },
  { title: '學號', key: 'uid', width: 120, render: (r) => r.refCase?.memberUid ?? '' },
  { title: '學生姓名', key: 'name', width: 110, render: (r) => r.refCase?.memberName ?? '' },
  { title: '性別', key: 'sex', width: 64, align: 'center', render: (r) => r.refCase?.memberSex ?? '' },
  { title: '系所年級', key: 'dept', minWidth: 160, ellipsis: { tooltip: true }, render: (r) => (r.refCase ? deptFull(r.refCase) : '') },
  {
    title: '危機評估', key: 'level', width: 120,
    render: (r) => h(LevelBadge, { label: r.refLevel?.content ?? '', color: r.refLevel?.colorValue ?? null })
  },
  { title: '處理方式', key: 'process', width: 120, render: (r) => r.refProcess?.content ?? '' },
  { title: '紀錄心理師', key: 'keyinUser', width: 110, render: (r) => r.refkeyinUser?.username ?? r.keyinUser },
  {
    title: '晤談日期', key: 'keyinDate', width: 150,
    render: (r) => h('span', null, [
      formatDateTime(r.keyinDate),
      r.refCase?.isClose ? h(NTag, { size: 'tiny', bordered: false, style: 'margin-left:6px' }, { default: () => '已結案' }) : null
    ])
  },
  {
    title: '操作', key: 'actions', width: 90, align: 'right',
    render: (r) => h(NButton, { size: 'small', secondary: true, type: 'primary', attrType: 'button', onClick: () => router.push(`/talks/${r.id}`) }, { default: () => '查看' })
  }
]

/** @param {TalkRecord} r */
const rowKey = (r) => r.id
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1>諮商紀錄</h1>
        <div v-if="caseId === null" class="sub">依角色顯示可檢視的晤談紀錄；可用學號或姓名搜尋</div>
        <div v-else-if="caseInfo" class="sub">
          個案 #{{ caseInfo.id }}：{{ caseInfo.memberUid }} {{ caseInfo.memberName }}（{{ deptFull(caseInfo) }}）
          <n-tag v-if="caseInfo.isClose" size="small" :bordered="false" style="margin-left: 6px">已結案</n-tag>
        </div>
      </div>
      <div class="head-actions">
        <template v-if="caseId !== null">
          <n-button attr-type="button" quaternary @click="clearCaseFilter">
            <template #icon><n-icon><arrow-left /></n-icon></template>
            全部紀錄
          </n-button>
          <n-button type="primary" attr-type="button" :disabled="caseInfo?.isClose === true" @click="createForCase">
            <template #icon><n-icon><plus /></n-icon></template>
            新增晤談紀錄
          </n-button>
        </template>
        <router-link v-else to="/cases" class="hint-link">從「個案追蹤」選擇個案以新增紀錄</router-link>
      </div>
    </div>

    <n-card class="card-soft" :bordered="false">
      <n-form v-if="caseId === null" class="search" inline :show-feedback="false" @submit.prevent="onSearch">
        <n-input v-model:value="keyword" placeholder="輸入學號或姓名" clearable :maxlength="50" style="width: 260px" />
        <n-button type="primary" attr-type="submit" :loading="loading" :disabled="loading">
          <template #icon><n-icon><search /></n-icon></template>
          搜尋
        </n-button>
      </n-form>

      <n-alert v-if="loadError" type="error" :show-icon="false" style="margin-bottom: 12px">{{ loadError }}</n-alert>

      <n-data-table
        :columns="columns"
        :data="rows"
        :loading="loading"
        :row-key="rowKey"
        :pagination="pagination"
        :remote="caseId === null"
        :scroll-x="1100"
        :bordered="false"
        @update:page="onPage"
        @update:page-size="onPageSize"
      >
        <template #empty><span class="muted">尚無資料</span></template>
      </n-data-table>
    </n-card>
  </div>
</template>

<style scoped>
.head-actions {
  display: flex;
  gap: 8px;
  align-items: center;
}
.hint-link {
  color: var(--c-ink-muted);
  font-size: 13px;
}
.search {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
}
</style>
