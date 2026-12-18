<script setup>
// @ts-check
/**
 * 個案基本資料清單：/members
 * GET /members?q=&page=&pageSize=（q 比對學號完全相同或姓名部分相同）
 */
import { ref, h, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { NCard, NButton, NDataTable, NForm, NInput, NIcon, NAlert, NSpace } from 'naive-ui'
import { Search, Plus, FolderPlus } from '@vicons/tabler'
import { api, errorMessage } from '../../api/client.js'
import { formatDateTime } from '../../utils/format.js'
import CaseEditModal from '../cases/CaseEditModal.vue'

/** @typedef {import('./types.js').Member} Member */
/** @typedef {import('../cases/types.js').CaseRow} CaseRow */

const router = useRouter()

/** @type {import('vue').Ref<Member[]>} */
const rows = ref([])
const loading = ref(false)
const loadError = ref('')
const keyword = ref('')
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

async function load () {
  if (loading.value) return
  loading.value = true
  loadError.value = ''
  try {
    const { data, meta } = await api.get('/members', {
      params: {
        q: appliedKeyword.value === '' ? undefined : appliedKeyword.value,
        page: pagination.value.page,
        pageSize: pagination.value.pageSize
      }
    })
    rows.value = /** @type {Member[]} */ (data)
    pagination.value.itemCount = typeof meta?.total === 'number' ? meta.total : rows.value.length
  } catch (err) {
    rows.value = []
    loadError.value = errorMessage(err, '無法讀取基本資料')
  } finally {
    loading.value = false
  }
}
onMounted(load)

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
  void load()
}

/** @param {number} size */
function onPageSize (size) {
  pagination.value.pageSize = size
  pagination.value.page = 1
  void load()
}

// ---- 建立個案（沿用個案追蹤的建立視窗；從列上開啟會預填學號） ----
const showCase = ref(false)
const caseUid = ref('')
/** @param {string} [uid] */
function openCreateCase (uid = '') {
  caseUid.value = uid
  showCase.value = true
}
/** @param {CaseRow} row */
function onCaseSaved (row) {
  void router.push({ path: '/cases', query: { open: String(row.id) } })
}

/** @param {Member} m */
const deptFull = (m) => `${m.dept ?? ''}${m.grade ?? ''}${m.class ?? ''}`

/** @type {import('naive-ui').DataTableColumns<Member>} */
const columns = [
  {
    title: '#', key: 'no', width: 56, align: 'center',
    render: (_r, i) => h('span', { class: 'muted' }, String((pagination.value.page - 1) * pagination.value.pageSize + i + 1))
  },
  { title: '學號', key: 'uid', width: 130 },
  { title: '學生姓名', key: 'name', width: 120 },
  { title: '性別', key: 'sex', width: 64, align: 'center', render: (r) => r.sex ?? '' },
  { title: '系所年級', key: 'dept', minWidth: 180, ellipsis: { tooltip: true }, render: (r) => deptFull(r) },
  { title: '最後更新者', key: 'editor', width: 110, render: (r) => r.refEditor?.username ?? r.editor ?? '' },
  { title: '最後更新', key: 'updatedAt', width: 150, render: (r) => formatDateTime(r.updatedAt) },
  {
    title: '操作', key: 'actions', width: 190, align: 'right',
    render: (r) => h('div', { style: 'display:flex;gap:6px;justify-content:flex-end' }, [
      h(NButton, {
        size: 'small', secondary: true, attrType: 'button',
        onClick: () => openCreateCase(r.uid)
      }, { default: () => '建立個案' }),
      h(NButton, {
        size: 'small', secondary: true, type: 'primary', attrType: 'button',
        onClick: () => router.push(`/members/${encodeURIComponent(r.uid)}`)
      }, { default: () => '查看資料' })
    ])
  }
]

/** @param {Member} r */
const rowKey = (r) => r.uid
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1>基本資料</h1>
        <div class="sub">學生基本資料建檔；建檔後可在「個案追蹤」開案</div>
      </div>
      <n-space>
        <n-button attr-type="button" secondary @click="openCreateCase()">
          <template #icon><n-icon><folder-plus /></n-icon></template>
          建立個案
        </n-button>
        <n-button type="primary" attr-type="button" @click="router.push('/members/new')">
          <template #icon><n-icon><plus /></n-icon></template>
          新增基本資料
        </n-button>
      </n-space>
    </div>

    <n-card class="card-soft" :bordered="false">
      <n-form class="search" inline :show-feedback="false" @submit.prevent="onSearch">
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
        remote
        :scroll-x="900"
        :bordered="false"
        @update:page="onPage"
        @update:page-size="onPageSize"
      >
        <template #empty><span class="muted">尚無資料</span></template>
      </n-data-table>
    </n-card>

    <case-edit-modal v-model:show="showCase" :case-id="null" :initial-member-uid="caseUid" @saved="onCaseSaved" />
  </div>
</template>

<style scoped>
.search {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
}
</style>
