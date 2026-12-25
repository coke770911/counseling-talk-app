<script setup>
// @ts-check
/**
 * 報表圖表（D3.js 橫條圖）：切換分類與計算方式，匯出 PNG／SVG
 */
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { NCard, NSelect, NButton, NIcon, useMessage } from 'naive-ui'
import { Download } from '@vicons/tabler'
import { api } from '../../api/client.js'
import { drawBarChart, exportBarChart } from '../../utils/barChart.js'
import { groupRows } from './stats.js'

const props = defineProps({
  /** 報表名稱，用於標題與檔名 */
  title: { type: String, required: true },
  /** 查詢期間的說明，例如 2026-08-01～2026-12-25 */
  period: { type: String, required: true },
  rows: { type: /** @type {import('vue').PropType<import('./stats.js').Row[]>} */ (Array), required: true },
  config: { type: /** @type {import('vue').PropType<import('./stats.js').ChartConfig>} */ (Object), required: true }
})

const message = useMessage()
const dimIndex = ref(0)
const measureIndex = ref(0)
const dimOptions = computed(() => props.config.dimensions.map((d, i) => ({ label: `依${d.label}`, value: i })))
const measureOptions = computed(() => props.config.measures.map((m, i) => ({ label: m.label, value: i })))

const dimension = computed(() => props.config.dimensions[dimIndex.value])
const measure = computed(() => props.config.measures[measureIndex.value])
const items = computed(() => groupRows(props.rows, dimension.value, measure.value))
const total = computed(() => measure.value.value(props.rows))
const chartText = computed(() => ({
  title: `${props.title}：依${dimension.value.label}`,
  subtitle: `${measure.value.label}（合計 ${total.value.toLocaleString()} ${measure.value.unit}），${props.period}`,
  note: dimension.value.note
}))

/** @type {import('vue').Ref<HTMLDivElement | null>} */
const box = ref(null)
/** @type {import('vue').Ref<SVGSVGElement | null>} */
const svg = ref(null)
const tip = ref(/** @type {{ name: string, value: string, x: number, y: number } | null} */ (null))

/**
 * @param {import('../../utils/barChart.js').BarItem | null} item
 * @param {Event} [event]
 */
function onHover (item, event) {
  if (item === null || event === undefined || box.value === null) {
    tip.value = null
    return
  }
  const area = box.value.getBoundingClientRect()
  const target = /** @type {Element} */ (event.currentTarget).getBoundingClientRect()
  // 滑鼠跟著游標，鍵盤聚焦則放在該列中央
  const px = event instanceof PointerEvent ? event.clientX : target.left + target.width / 2
  const share = total.value > 0 ? `（${(item.value / total.value * 100).toFixed(1)}%）` : ''
  tip.value = {
    name: item.name,
    value: `${item.value.toLocaleString()} ${measure.value.unit}${share}`,
    x: Math.min(Math.max(px - area.left, 90), area.width - 90),
    y: target.top - area.top
  }
}

let width = 0
function render () {
  if (svg.value === null || width === 0) return
  tip.value = null
  drawBarChart(svg.value, items.value, { ...chartText.value, width, onHover })
}

const observer = new ResizeObserver(([entry]) => {
  const w = Math.floor(entry.contentRect.width)
  if (w === width) return
  width = w
  render()
})
onMounted(() => { if (box.value !== null) observer.observe(box.value) })
onBeforeUnmount(() => observer.disconnect())
watch([items, chartText], render)

const exporting = ref(false)
/** @param {'png' | 'svg'} format */
async function onExport (format) {
  if (exporting.value) return
  exporting.value = true
  const fileName = `${props.title}_依${dimension.value.label}_${measure.value.label}_${props.period}.${format}`
  try {
    await exportBarChart(items.value, chartText.value, format, fileName)
    // 圖檔在瀏覽器產生，由前端回報給操作紀錄；回報失敗不影響下載
    api.post('/audit-logs/exports', { resource: 'report', summary: `圖表 ${fileName}` }).catch(() => {})
  } catch {
    message.error('圖表匯出失敗，請稍後再試。')
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <n-card class="card-soft chart-card" :bordered="false">
    <div class="bar">
      <n-select v-model:value="dimIndex" :options="dimOptions" aria-label="圖表分類" style="width: 170px" />
      <n-select v-if="measureOptions.length > 1" v-model:value="measureIndex" :options="measureOptions" aria-label="計算方式" style="width: 140px" />
      <div class="export">
        <n-button attr-type="button" :disabled="exporting" @click="onExport('png')">
          <template #icon><n-icon><download /></n-icon></template>
          匯出 PNG
        </n-button>
        <n-button attr-type="button" :disabled="exporting" @click="onExport('svg')">
          <template #icon><n-icon><download /></n-icon></template>
          匯出 SVG
        </n-button>
      </div>
    </div>
    <div ref="box" class="plot">
      <svg ref="svg" />
      <div v-if="tip !== null" class="tip" :style="{ left: `${tip.x}px`, top: `${tip.y}px` }">
        <strong>{{ tip.value }}</strong>
        <span>{{ tip.name }}</span>
      </div>
    </div>
  </n-card>
</template>

<style scoped>
.chart-card { margin-bottom: 16px; }
.bar { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 8px; }
.export { display: flex; gap: 8px; margin-left: auto; }
.plot { position: relative; min-width: 0; }
.plot svg { display: block; max-width: 100%; }
.plot :deep(g[tabindex]:focus-visible) path { stroke: var(--c-ink); stroke-width: 2; }
.tip {
  position: absolute; transform: translate(-50%, calc(-100% - 4px)); pointer-events: none; z-index: 1;
  display: flex; flex-direction: column; padding: 6px 12px; white-space: nowrap;
  background: var(--c-surface); border: 1px solid var(--c-line); border-radius: 8px; box-shadow: var(--shadow-card); font-size: 13px;
}
.tip span { color: var(--c-ink-soft); }
</style>
