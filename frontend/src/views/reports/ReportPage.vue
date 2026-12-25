<script setup>
// @ts-check
/**
 * 報表共用版面：查詢條件（日期區間或學期）、統計卡、圖表、資料表、下載 Excel
 */
import { ref, computed, h } from 'vue'
import { NCard, NDatePicker, NSelect, NButton, NDataTable, NEmpty, NIcon, NSpace, useMessage } from 'naive-ui'
import { Search, Download } from '@vicons/tabler'
import { api, errorMessage } from '../../api/client.js'
import { exportXlsx } from '../../utils/excel.js'
import { tsToDateParam } from '../../utils/format.js'
import ReportChart from './ReportChart.vue'

/**
 * @typedef {object} ReportColumn
 * @property {string} title
 * @property {string} key
 * @property {number} [width] 表格欄寬（px）
 */

/** @typedef {{ label: string, value: string | number }} StatItem */
/** @typedef {Record<string, unknown>} Row */

const props = defineProps({
  /** 頁面標題 */
  title: { type: String, required: true },
  /** 說明文字 */
  description: { type: String, default: '' },
  /** API 路徑，例如 /reports/dept-talk-counts */
  endpoint: { type: String, required: true },
  /** range：日期區間（from/to）；semester：學期 */
  mode: { type: /** @type {import('vue').PropType<'range' | 'semester'>} */ (String), default: 'range' },
  columns: { type: /** @type {import('vue').PropType<ReportColumn[]>} */ (Array), required: true },
  /** 下載檔名 */
  fileName: { type: String, required: true },
  /** 是否顯示 No. 序號欄 */
  rowNumber: { type: Boolean, default: true },
  /** 由資料計算統計卡 */
  stats: { type: /** @type {import('vue').PropType<(rows: Row[]) => StatItem[]>} */ (Function), default: null },
  /** 圖表的分類與計算方式 */
  chart: { type: /** @type {import('vue').PropType<import('./stats.js').ChartConfig>} */ (Object), required: true }
})

const message = useMessage()

/**
 * 本學期起日：8/1～1/31 為上學期、2/1～7/31 為下學期
 * @param {Date} now
 * @returns {Date}
 */
function semesterStart (now) {
  const y = now.getFullYear()
  const m = now.getMonth() + 1
  if (m >= 8) return new Date(y, 7, 1)
  if (m === 1) return new Date(y - 1, 7, 1)
  return new Date(y, 1, 1)
}

/**
 * 近 6 學年的學期代碼（民國年 + 1/2），新到舊
 * @param {Date} now
 * @returns {string[]}
 */
function recentSemesters (now) {
  const twYear = now.getFullYear() - 1911
  /** @type {string[]} */
  const list = []
  for (let y = twYear; y >= twYear - 5; y--) list.push(`${y}2`, `${y}1`)
  return list
}

/**
 * 目前學期代碼（8 月起為新學年上學期）
 * @param {Date} now
 * @returns {string}
 */
function currentSemester (now) {
  const m = now.getMonth() + 1
  const academicYear = (m >= 8 ? now.getFullYear() : now.getFullYear() - 1) - 1911
  return `${academicYear}${m >= 8 || m === 1 ? 1 : 2}`
}

const now = new Date()
/** @type {import('vue').Ref<[number, number] | null>} */
const range = ref([semesterStart(now).getTime(), now.getTime()])
const semester = ref(currentSemester(now))
const semesterOptions = recentSemesters(now).map(s => ({ label: `${s.slice(0, -1)} 學年度第 ${s.slice(-1)} 學期（${s}）`, value: s }))

const loading = ref(false)
const exporting = ref(false)
const searched = ref(false)
/** 目前結果的查詢期間（查詢後再改條件也不受影響） */
const period = ref('')
/** @type {import('vue').Ref<Row[]>} */
const rows = ref([])

/** @type {import('vue').ComputedRef<import('naive-ui').DataTableColumns<Row>>} */
const tableColumns = computed(() => {
  /** @type {import('naive-ui').DataTableColumns<Row>} */
  const cols = props.columns.map(c => ({
    title: c.title,
    key: c.key,
    width: c.width,
    ellipsis: { tooltip: true },
    render: (row) => {
      const v = row[c.key]
      return v === null || v === undefined ? '' : String(v)
    }
  }))
  if (props.rowNumber) {
    cols.unshift({ title: 'No.', key: '__no', width: 64, align: 'center', render: (_row, index) => h('span', { class: 'muted' }, String(index + 1)) })
  }
  return cols
})

const statItems = computed(() => (props.stats ? props.stats(rows.value) : []))

/** @returns {Record<string, string> | null} 查詢參數，條件不完整時回 null */
function buildParams () {
  if (props.mode === 'semester') return semester.value ? { semester: semester.value } : null
  if (range.value === null) return null
  return { from: tsToDateParam(range.value[0]), to: tsToDateParam(range.value[1]) }
}

/** 查詢（Enter 由 form submit 處理） */
async function onSubmit () {
  if (loading.value) return
  const params = buildParams()
  if (params === null) {
    message.warning(props.mode === 'semester' ? '請選擇學期' : '請選擇日期區間')
    return
  }
  loading.value = true
  try {
    const { data } = await api.get(props.endpoint, { params })
    rows.value = /** @type {Row[]} */ (data ?? [])
    period.value = props.mode === 'semester'
      ? `${params.semester.slice(0, -1)} 學年度第 ${params.semester.slice(-1)} 學期`
      : `${params.from}～${params.to}`
    searched.value = true
  } catch (err) {
    message.error(errorMessage(err, '查詢失敗，請稍後再試。'))
  } finally {
    loading.value = false
  }
}

async function onExport () {
  if (exporting.value || rows.value.length === 0) return
  exporting.value = true
  try {
    await exportXlsx(rows.value, props.columns.map(c => ({ title: c.title, key: c.key })), props.fileName, { resource: 'report' })
  } catch {
    message.error('下載失敗，請稍後再試。')
  } finally {
    exporting.value = false
  }
}

const pagination = { pageSize: 50, showSizePicker: true, pageSizes: [20, 50, 100, 200] }
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1>{{ title }}</h1>
        <div v-if="description" class="sub">{{ description }}</div>
      </div>
    </div>

    <n-card class="card-soft filter" :bordered="false">
      <form class="filter-form" @submit.prevent="onSubmit">
        <label v-if="mode === 'range'" class="field">
          <span>日期區間</span>
          <n-date-picker v-model:value="range" type="daterange" :clearable="false" start-placeholder="開始日期" end-placeholder="結束日期" style="width: 300px" />
        </label>
        <label v-else class="field">
          <span>學期</span>
          <n-select v-model:value="semester" :options="semesterOptions" style="width: 280px" />
        </label>
        <n-space class="actions">
          <n-button attr-type="submit" type="primary" :loading="loading" :disabled="loading">
            <template #icon><n-icon><search /></n-icon></template>
            查詢
          </n-button>
          <n-button attr-type="button" :disabled="rows.length === 0 || exporting" :loading="exporting" @click="onExport">
            <template #icon><n-icon><download /></n-icon></template>
            下載 Excel
          </n-button>
        </n-space>
      </form>
    </n-card>

    <div v-if="searched && statItems.length > 0" class="stats">
      <div v-for="s in statItems" :key="s.label" class="stat">
        <div class="stat-label">{{ s.label }}</div>
        <div class="stat-value">{{ s.value }}</div>
      </div>
    </div>

    <report-chart v-if="searched && rows.length > 0" :title="title" :period="period" :rows="rows" :config="chart" />

    <n-card class="card-soft" :bordered="false" :content-style="{ padding: '8px 8px 16px' }">
      <n-empty v-if="!searched && !loading" description="設定查詢條件後按「查詢」" style="padding: 56px 0" />
      <n-data-table
        v-else
        :columns="tableColumns"
        :data="rows"
        :loading="loading"
        :pagination="pagination"
        :bordered="false"
        :scroll-x="Math.max(720, columns.length * 120)"
        size="small"
        striped
      />
    </n-card>
  </div>
</template>

<style scoped>
.filter { margin-bottom: 16px; }
.filter-form { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 16px; }
.field { display: flex; flex-direction: column; gap: 6px; }
.field > span { font-size: 14px; color: var(--c-ink-soft); }
.stats { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 12px; margin-bottom: 16px; }
.stat { background: var(--c-surface); border: 1px solid var(--c-line); border-radius: var(--radius-card); padding: 14px 18px; box-shadow: var(--shadow-card); }
.stat-label { font-size: 13px; color: var(--c-ink-muted); }
.stat-value { font-size: 26px; font-weight: 600; color: var(--c-sage); margin-top: 2px; font-variant-numeric: tabular-nums; }
</style>
