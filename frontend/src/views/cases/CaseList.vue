<script setup>
// @ts-check
/**
 * 個案追蹤清單：搜尋、狀態篩選、展開看晤談紀錄、新增／修改／刪除個案、前往晤談與結案
 */
import { ref, h, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter, RouterLink } from 'vue-router'
import {
  NCard, NInput, NButton, NDataTable, NRadioGroup, NRadioButton, NTag, NSpace, NIcon, NTooltip, NEmpty, useDialog, useMessage
} from 'naive-ui'
import { Search, Plus, Pencil, Trash, Notes, FileCheck, Eye } from '@vicons/tabler'
import { api, errorMessage } from '../../api/client.js'
import { can } from '../../auth.js'
import { formatDateTime } from '../../utils/format.js'
import CaseEditModal from './CaseEditModal.vue'

/** @typedef {import('./types.js').CaseRow} CaseRow */
/** @typedef {import('./types.js').TalkSummary} TalkSummary */

const route = useRoute()
const router = useRouter()
const dialog = useDialog()
const message = useMessage()

const keyword = ref('')
/** @type {import('vue').Ref<'open' | 'closed' | 'all'>} */
const status = ref('open')
const loading = ref(false)
/** @type {import('vue').Ref<CaseRow[]>} */
const rows = ref([])

const showModal = ref(false)
/** @type {import('vue').Ref<number | null>} */
const editingId = ref(null)
const modalReadonly = ref(false)

const pagination = ref({ page: 1, pageSize: 10, showSizePicker: true, pageSizes: [10, 20, 50] })

async function load () {
  if (loading.value) return
  loading.value = true
  try {
    const { data } = await api.get('/cases', { params: { q: keyword.value.trim(), status: status.value } })
    rows.value = /** @type {CaseRow[]} */ (data)
    pagination.value.page = 1
  } catch (err) {
    message.error(errorMessage(err, '無法讀取個案清單'))
  } finally {
    loading.value = false
  }
}

function onSearch () { void load() }
watch(status, () => { void load() })

/** 通知連結 ?open=<id>：自動開啟該個案（無修改權時唯讀） */
function openFromQuery () {
  const raw = route.query.open
  const id = typeof raw === 'string' ? Number(raw) : NaN
  if (!Number.isInteger(id) || id <= 0) return
  editingId.value = id
  modalReadonly.value = !can('case.edit')
  showModal.value = true
  void router.replace({ query: { ...route.query, open: undefined } })
}

onMounted(() => {
  void load()
  openFromQuery()
})
watch(() => route.query.open, openFromQuery)

function onCreate () {
  editingId.value = null
  modalReadonly.value = false
  showModal.value = true
}

/** @param {CaseRow} row */
function onEdit (row) {
  editingId.value = row.id
  modalReadonly.value = !can('case.edit') || row.isClose
  showModal.value = true
}

/** @param {CaseRow} row */
function onDelete (row) {
  dialog.warning({
    title: '刪除個案',
    content: `確定要刪除「${row.memberName ?? row.memberUid}」的個案追蹤資料嗎？`,
    positiveText: '刪除',
    negativeText: '取消',
    onPositiveClick: async () => {
      try {
        await api.del(`/cases/${row.id}`)
        message.success('已刪除個案')
        await load()
      } catch (err) {
        message.error(errorMessage(err))
        return false
      }
    }
  })
}

function onSaved () { void load() }
/** @param {number} p */
function onPage (p) { pagination.value.page = p }
/** @param {number} s */
function onPageSize (s) { pagination.value.pageSize = s; pagination.value.page = 1 }

/** @param {string | null | undefined} color @param {string} text */
const levelDot = (color, text) => h('span', { class: 'level' }, [
  h('span', { class: 'level-dot', style: { background: color ?? '#A6FFA6' } }),
  text
])

/** 展開列：該個案的晤談紀錄 @param {CaseRow} row */
function renderExpand (row) {
  const talks = [...(row.hasTalkRecord ?? [])].sort((a, b) => new Date(b.keyinDate).getTime() - new Date(a.keyinDate).getTime())
  if (talks.length === 0) return h(NEmpty, { description: '尚無晤談紀錄', size: 'small', style: 'padding: 12px 0' })
  return h('div', { class: 'talks' }, [
    h('div', { class: 'talks-title' }, `晤談紀錄 ${talks.length} 筆`),
    h('table', { class: 'talks-table' }, [
      h('thead', h('tr', ['晤談日期', '填寫心理師', '處理方式', '評估等級', ''].map(t => h('th', t)))),
      h('tbody', talks.map((t) => h('tr', { key: t.id }, [
        h('td', formatDateTime(t.keyinDate)),
        h('td', t.refkeyinUser?.username ?? t.keyinUser),
        h('td', t.refProcess?.content ?? ''),
        h('td', t.refLevel ? levelDot(t.refLevel.colorValue, t.refLevel.content) : ''),
        h('td', h(RouterLink, { to: `/talks/${t.id}`, class: 'link' }, { default: () => '查看' }))
      ])))
    ])
  ])
}

/**
 * 小圖示按鈕
 * @param {string} tip
 * @param {import('vue').Component} icon
 * @param {() => void} onClick
 * @param {'default' | 'primary' | 'error'} [type]
 */
const iconBtn = (tip, icon, onClick, type = 'default') => h(NTooltip, null, {
  trigger: () => h(NButton, { size: 'small', quaternary: true, circle: true, type, 'aria-label': tip, attrType: 'button', onClick },
    { icon: () => h(NIcon, null, { default: () => h(icon) }) }),
  default: () => tip
})

/** @type {import('vue').ComputedRef<import('naive-ui').DataTableColumns<CaseRow>>} */
const columns = computed(() => [
  { type: 'expand', renderExpand, expandable: () => true },
  { title: '學號', key: 'memberUid', width: 110 },
  {
    title: '學生',
    key: 'memberName',
    minWidth: 120,
    render: (r) => h('div', { class: 'who' }, [
      h('span', { class: 'name' }, r.memberName ?? ''),
      h('span', { class: 'sub' }, [r.memberSex, r.memberDeptFull ?? r.memberDept].filter(Boolean).join('・'))
    ])
  },
  { title: '身份', key: 'refIdentity', minWidth: 90, render: (r) => r.refIdentity?.content ?? '' },
  { title: '來源', key: 'refSource', minWidth: 90, render: (r) => r.refSource?.content ?? '' },
  { title: '個管員', key: 'caseManage', minWidth: 80, render: (r) => r.refcaseManage?.username ?? '' },
  { title: '心理師', key: 'caseAssign', minWidth: 80, render: (r) => r.refcaseAssign?.username ?? h('span', { class: 'muted' }, '未指派') },
  { title: '晤談', key: 'talks', width: 64, align: 'center', render: (r) => String(r.hasTalkRecord?.length ?? 0) },
  {
    title: '進度',
    key: 'isClose',
    width: 88,
    render: (r) => h(NTag, { size: 'small', bordered: false, type: r.isClose ? 'default' : 'success' }, { default: () => r.isClose ? '已結案' : '追蹤中' })
  },
  {
    title: '操作',
    key: 'actions',
    width: 210,
    render: (r) => {
      /** @type {import('vue').VNode[]} */
      const btns = []
      if (r.isClose) {
        btns.push(h(NButton, { size: 'small', secondary: true, attrType: 'button', onClick: () => router.push(`/cases/${r.id}/closure`) },
          { default: () => '結案紀錄', icon: () => h(NIcon, null, { default: () => h(FileCheck) }) }))
        btns.push(iconBtn('個案資料', Eye, () => onEdit(r)))
      } else {
        btns.push(h(NButton, { size: 'small', type: 'primary', secondary: true, attrType: 'button', onClick: () => router.push({ path: '/talks/new', query: { caseId: String(r.id) } }) },
          { default: () => '晤談', icon: () => h(NIcon, null, { default: () => h(Notes) }) }))
        if ((r.hasTalkRecord?.length ?? 0) > 0 && can('case.close')) btns.push(iconBtn('結案', FileCheck, () => router.push(`/cases/${r.id}/closure`)))
        btns.push(iconBtn(can('case.edit') ? '修改' : '個案資料', can('case.edit') ? Pencil : Eye, () => onEdit(r)))
        if (can('case.delete')) btns.push(iconBtn('刪除', Trash, () => onDelete(r), 'error'))
      }
      btns.push(iconBtn('晤談紀錄清單', Notes, () => router.push({ path: '/talks', query: { caseId: String(r.id) } })))
      return h(NSpace, { size: 2, wrap: false, align: 'center' }, { default: () => btns })
    }
  }
])

const summary = computed(() => {
  const open = rows.value.filter(r => !r.isClose).length
  return `共 ${rows.value.length} 件${status.value === 'all' ? `，追蹤中 ${open} 件` : ''}`
})
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1>個案追蹤</h1>
        <div class="sub">{{ summary }}</div>
      </div>
      <n-button v-if="can('case.create')" type="primary" attr-type="button" @click="onCreate">
        <template #icon><n-icon><plus /></n-icon></template>
        新增個案
      </n-button>
    </div>

    <n-card class="card-soft">
      <div class="toolbar">
        <form class="search" @submit.prevent="onSearch">
          <n-input v-model:value="keyword" placeholder="學號或姓名" clearable :maxlength="50" style="max-width: 280px">
            <template #prefix><n-icon><search /></n-icon></template>
          </n-input>
          <n-button attr-type="submit" :loading="loading" :disabled="loading">搜尋</n-button>
        </form>
        <n-radio-group v-model:value="status" size="small">
          <n-radio-button value="open">追蹤中</n-radio-button>
          <n-radio-button value="closed">已結案</n-radio-button>
          <n-radio-button value="all">全部</n-radio-button>
        </n-radio-group>
      </div>

      <n-data-table
        :columns="columns"
        :data="rows"
        :loading="loading"
        :pagination="pagination"
        :row-key="(r) => r.id"
        :scroll-x="980"
        :bordered="false"
        size="small"
        @update:page="onPage"
        @update:page-size="onPageSize"
      >
        <template #empty><n-empty description="查無個案資料" /></template>
      </n-data-table>
    </n-card>

    <case-edit-modal v-model:show="showModal" :case-id="editingId" :readonly="modalReadonly" @saved="onSaved" />
  </div>
</template>

<style scoped>
.toolbar { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }
.search { display: flex; gap: 8px; flex: 1; min-width: 240px; }
:deep(.who) { display: flex; flex-direction: column; line-height: 1.35; }
:deep(.who .name) { font-weight: 500; }
:deep(.who .sub) { font-size: 12px; color: var(--c-ink-muted); }
:deep(.talks) { padding: 4px 8px 8px 40px; }
:deep(.talks-title) { font-size: 13px; color: var(--c-ink-soft); margin-bottom: 6px; }
:deep(.talks-table) { border-collapse: collapse; width: 100%; max-width: 720px; font-size: 13px; }
:deep(.talks-table th) { text-align: left; font-weight: 500; color: var(--c-ink-muted); padding: 6px 10px; border-bottom: 1px solid var(--c-line); }
:deep(.talks-table td) { padding: 6px 10px; border-bottom: 1px solid #F1EEE8; }
:deep(.level) { display: inline-flex; align-items: center; gap: 6px; }
:deep(.level-dot) { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
:deep(.link) { color: var(--c-sage); text-decoration: none; }
:deep(.link:hover) { text-decoration: underline; }
</style>
