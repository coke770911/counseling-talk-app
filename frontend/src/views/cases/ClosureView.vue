<script setup>
// @ts-check
/**
 * 結案紀錄表
 * - 個案未結案：填寫結案紀錄（POST，同時把個案改為已結案）
 * - 個案已結案：顯示紀錄，可修改（PATCH）與列印
 */
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter, RouterLink } from 'vue-router'
import {
  NCard, NButton, NSelect, NCheckbox, NCheckboxGroup, NInput, NFormItem, NAlert, NSpin, NSpace, NTag, NIcon, useMessage, useDialog
} from 'naive-ui'
import { Printer, ArrowLeft, Pencil } from '@vicons/tabler'
import { api, ApiError, errorMessage } from '../../api/client.js'
import { can } from '../../auth.js'
import { lookups, toOptions } from '../../composables/lookups.js'
import { formatDate } from '../../utils/format.js'

/** @typedef {import('./types.js').CaseRow} CaseRow */
/** @typedef {import('./types.js').ClosureRecord} ClosureRecord */
/** @typedef {import('./types.js').TalkSummary} TalkSummary */
/** @typedef {import('../../composables/lookups.js').ThemeItem} ThemeItem */
/** @typedef {'evaluationAnalysis' | 'targetAchievement' | 'processed' | 'futureAdvice'} TextField */
/** @typedef {{ id: number | null, title: string, items: ThemeItem[] }} ThemeGroup */

/** 四個長文字欄位（與舊版結案紀錄表順序相同） */
/** @type {{ key: TextField, label: string }[]} */
const TEXT_FIELDS = [
  { key: 'evaluationAnalysis', label: '問題評估、分析' },
  { key: 'targetAchievement', label: '目標達成情形' },
  { key: 'processed', label: '處理情形' },
  { key: 'futureAdvice', label: '未來建議' }
]
const MAX_TEXT = 3000

const route = useRoute()
const router = useRouter()
const message = useMessage()
const dialog = useDialog()

const loading = ref(true)
const saving = ref(false)
const loadError = ref('')
const error = ref('')
/** @type {import('vue').Ref<Record<string, string>>} */
const fieldErrors = ref({})

/** @type {import('vue').Ref<CaseRow | null>} */
const caseRow = ref(null)
/** @type {import('vue').Ref<ClosureRecord | null>} */
const closure = ref(null)
/** @type {import('vue').Ref<TalkSummary[]>} */
const talks = ref([])
/** 已結案時是否進入修改模式 */
const editing = ref(false)

/** @type {import('vue').Ref<{ label: string, value: number }[]>} */
const reasonOptions = ref([])
/** @type {import('vue').Ref<ThemeGroup[]>} */
const themeGroups = ref([])

/** @type {import('vue').Ref<number | null>} */
const closeReason = ref(null)
/** @type {import('vue').Ref<number[]>} */
const themes = ref([])
/** @type {import('vue').Ref<Record<TextField, string>>} */
const texts = ref({ evaluationAnalysis: '', targetAchievement: '', processed: '', futureAdvice: '' })

const caseId = computed(() => Number(route.params.id))
const isClosed = computed(() => caseRow.value?.isClose === true)
/** 是否顯示可編輯表單 */
/** 具備結案權限才顯示填寫／修改表單 */
const canClose = computed(() => can('case.close'))
const formMode = computed(() => canClose.value && (!isClosed.value || editing.value))

const talkRange = computed(() => {
  if (talks.value.length === 0) return '—'
  const dates = talks.value.map(t => new Date(t.keyinDate).getTime()).sort((a, b) => a - b)
  return `${formatDate(new Date(dates[0]).toISOString())} ～ ${formatDate(new Date(dates[dates.length - 1]).toISOString())}`
})
const reasonLabel = computed(() => reasonOptions.value.find(o => o.value === closure.value?.closeReason)?.label ?? '—')
const deptFull = computed(() => {
  const c = caseRow.value
  if (c === null) return ''
  return c.memberDeptFull ?? [c.memberDept, c.memberGrade, c.memberClass].filter(Boolean).join(' ')
})

/**
 * 是否為上層分類（parentId 為 0 或 null）
 * @param {number | null} parentId
 * @returns {boolean}
 */
function isRoot (parentId) { return parentId === null || parentId === 0 }

/**
 * 主題依 parentId 分組：parentId 為 0 或 null 的是群組標題（正式資料為 0）
 * @param {ThemeItem[]} items
 * @returns {ThemeGroup[]}
 */
function groupThemes (items) {
  const parents = items.filter(i => isRoot(i.parentId))
  const children = items.filter(i => !isRoot(i.parentId))
  if (parents.length === 0 || children.length === 0) return [{ id: null, title: '', items }]
  /** @type {ThemeGroup[]} */
  const groups = parents.map(p => ({ id: p.id, title: p.content, items: children.filter(c => c.parentId === p.id) }))
  const orphan = children.filter(c => !parents.some(p => p.id === c.parentId))
  if (orphan.length > 0) groups.push({ id: null, title: '其他', items: orphan })
  return groups.filter(g => g.items.length > 0)
}

/** 把已存的結案紀錄填回表單 @param {ClosureRecord} c */
function fillForm (c) {
  closeReason.value = c.closeReason
  themes.value = [...c.themes]
  texts.value = {
    evaluationAnalysis: c.evaluationAnalysis ?? '',
    targetAchievement: c.targetAchievement ?? '',
    processed: c.processed ?? '',
    futureAdvice: c.futureAdvice ?? ''
  }
}

async function load () {
  loading.value = true
  loadError.value = ''
  editing.value = false
  closure.value = null
  try {
    const [caseRes, talkRes, reasons, themeItems] = await Promise.all([
      api.get(`/cases/${caseId.value}`),
      api.get(`/cases/${caseId.value}/talk-records`),
      lookups.closeItems(),
      lookups.themes()
    ])
    caseRow.value = /** @type {CaseRow} */ (caseRes.data)
    talks.value = /** @type {TalkSummary[]} */ (talkRes.data)
    reasonOptions.value = toOptions(reasons)
    themeGroups.value = groupThemes(themeItems)

    if (caseRow.value.isClose) {
      try {
        const { data } = await api.get(`/cases/${caseId.value}/closure`)
        closure.value = /** @type {ClosureRecord} */ (data)
        fillForm(closure.value)
      } catch (err) {
        // 舊資料可能有已結案但沒有結案紀錄的情況
        if (!(err instanceof ApiError && err.status === 404)) throw err
      }
    } else {
      closeReason.value = null
      themes.value = []
      texts.value = { evaluationAnalysis: '', targetAchievement: '', processed: '', futureAdvice: '' }
    }
  } catch (err) {
    loadError.value = errorMessage(err, '無法讀取個案資料')
  } finally {
    loading.value = false
  }
}

onMounted(load)
watch(caseId, load)

function startEdit () {
  if (closure.value !== null) fillForm(closure.value)
  error.value = ''
  fieldErrors.value = {}
  editing.value = true
}

function cancelEdit () {
  if (closure.value !== null) fillForm(closure.value)
  editing.value = false
}

/** 送出前檢查 @returns {boolean} */
function validate () {
  /** @type {Record<string, string>} */
  const errs = {}
  if (closeReason.value === null) errs.closeReason = '請選擇結案原因'
  for (const f of TEXT_FIELDS) {
    if (texts.value[f.key].length > MAX_TEXT) errs[f.key] = `不可超過 ${MAX_TEXT} 字`
  }
  fieldErrors.value = errs
  return Object.keys(errs).length === 0
}

async function save () {
  const body = { closeReason: closeReason.value, themes: themes.value, ...texts.value }
  saving.value = true
  try {
    if (isClosed.value && closure.value !== null) {
      const { data } = await api.patch(`/cases/${caseId.value}/closure`, body)
      closure.value = /** @type {ClosureRecord} */ (data)
      fillForm(closure.value)
      editing.value = false
      message.success('已更新結案紀錄')
    } else {
      await api.post(`/cases/${caseId.value}/closure`, body)
      message.success('已結案')
      await load()
    }
  } catch (err) {
    if (err instanceof ApiError && Object.keys(err.errors).length > 0) fieldErrors.value = err.errors
    error.value = errorMessage(err)
  } finally {
    saving.value = false
  }
}

function onSubmit () {
  if (saving.value) return
  error.value = ''
  if (!validate()) return
  // 已結案但沒有結案紀錄：後端不允許補建（409），直接提示
  if (isClosed.value && closure.value === null) {
    error.value = '此個案已結案但沒有結案紀錄，無法補建'
    return
  }
  if (!isClosed.value) {
    dialog.warning({
      title: '確認結案',
      content: '送出後個案會改為「已結案」，心理師將無法再新增晤談紀錄。確定要結案嗎？',
      positiveText: '確認結案',
      negativeText: '取消',
      onPositiveClick: () => { void save() }
    })
    return
  }
  void save()
}

function onPrint () { window.print() }
</script>

<template>
  <div class="page">
    <div class="page-head no-print">
      <div>
        <h1>結案紀錄</h1>
        <div class="sub">
          <router-link to="/cases" class="back"><n-icon><arrow-left /></n-icon> 回個案追蹤</router-link>
        </div>
      </div>
      <n-space v-if="!loading && !loadError && isClosed && closure && !editing">
        <n-button v-if="canClose" attr-type="button" @click="startEdit">
          <template #icon><n-icon><pencil /></n-icon></template>修改
        </n-button>
        <n-button attr-type="button" type="primary" @click="onPrint">
          <template #icon><n-icon><printer /></n-icon></template>列印
        </n-button>
      </n-space>
    </div>

    <n-spin :show="loading">
      <n-alert v-if="loadError" type="error" :show-icon="false" aria-live="polite">{{ loadError }}</n-alert>

      <n-card v-else-if="caseRow" class="card-soft sheet">
        <h2 class="print-only sheet-title">亞東科技大學諮商中心諮商服務結案紀錄表</h2>

        <!-- 個案摘要 -->
        <div class="summary">
          <div><span class="k">學號</span>{{ caseRow.memberUid }}</div>
          <div><span class="k">姓名</span>{{ caseRow.memberName }}</div>
          <div class="wide"><span class="k">系級</span>{{ deptFull }}</div>
          <div><span class="k">心理師</span>{{ caseRow.refcaseAssign?.username ?? '—' }}</div>
          <div><span class="k">個管員</span>{{ caseRow.refcaseManage?.username ?? '—' }}</div>
          <div class="wide"><span class="k">晤談日期</span>{{ talkRange }}（共 {{ talks.length }} 次）</div>
          <div v-if="closure"><span class="k">結案心理師</span>{{ closure.refkeyinUser?.username ?? closure.keyinUser }}</div>
          <div v-if="closure"><span class="k">結案日期</span>{{ formatDate(closure.createdAt) }}</div>
          <div class="no-print">
            <span class="k">狀態</span>
            <n-tag size="small" :bordered="false" :type="isClosed ? 'default' : 'success'">{{ isClosed ? '已結案' : '追蹤中' }}</n-tag>
          </div>
        </div>

        <n-alert v-if="!isClosed && !canClose" type="info" :show-icon="false" class="gap no-print">
          你的角色沒有結案權限，請洽個管員。
        </n-alert>
        <n-alert v-if="!isClosed && talks.length === 0" type="warning" :show-icon="false" class="gap no-print">
          此個案尚未有晤談紀錄，無法結案。
        </n-alert>
        <n-alert v-if="isClosed && !closure" type="info" :show-icon="false" class="gap">
          此個案已結案，但沒有結案紀錄。
        </n-alert>

        <!-- 表單（填寫或修改） -->
        <form v-if="formMode && !(isClosed && !closure)" class="no-print-form" novalidate @submit.prevent="onSubmit">
          <n-form-item label="結案原因" :feedback="fieldErrors.closeReason" :validation-status="fieldErrors.closeReason ? 'error' : undefined">
            <n-select v-model:value="closeReason" :options="reasonOptions" placeholder="請選擇" :disabled="saving" style="max-width: 320px" />
          </n-form-item>

          <n-form-item label="會談主題" :feedback="fieldErrors.themes" :validation-status="fieldErrors.themes ? 'error' : undefined">
            <n-checkbox-group v-model:value="themes" :disabled="saving">
              <div class="theme-grid">
                <fieldset v-for="g in themeGroups" :key="g.id ?? 'flat'" class="theme-group">
                  <legend v-if="g.title">【{{ g.title }}】</legend>
                  <n-checkbox v-for="t in g.items" :key="t.id" :value="t.id" :label="t.content" />
                </fieldset>
              </div>
            </n-checkbox-group>
          </n-form-item>

          <n-form-item
            v-for="f in TEXT_FIELDS"
            :key="f.key"
            :label="f.label"
            :feedback="fieldErrors[f.key]"
            :validation-status="fieldErrors[f.key] ? 'error' : undefined"
          >
            <n-input
              v-model:value="texts[f.key]"
              type="textarea"
              :maxlength="MAX_TEXT"
              show-count
              :autosize="{ minRows: 4, maxRows: 14 }"
              :disabled="saving"
            />
          </n-form-item>

          <n-alert v-if="error" type="error" :show-icon="false" aria-live="polite" class="gap">{{ error }}</n-alert>

          <n-space justify="end">
            <n-button v-if="editing" attr-type="button" :disabled="saving" @click="cancelEdit">取消</n-button>
            <n-button
              attr-type="submit"
              type="primary"
              :loading="saving"
              :disabled="saving || (!isClosed && talks.length === 0)"
            >
              {{ isClosed ? '儲存修改' : '送出並結案' }}
            </n-button>
          </n-space>
        </form>

        <!-- 檢視（也是列印版面） -->
        <div v-else-if="closure" class="view">
          <section>
            <h3>結案原因</h3>
            <p>{{ reasonLabel }}</p>
          </section>
          <section>
            <h3>會談主題</h3>
            <div class="theme-grid">
              <div v-for="g in themeGroups" :key="g.id ?? 'flat'" class="theme-group">
                <div v-if="g.title" class="legend">【{{ g.title }}】</div>
                <div v-for="t in g.items" :key="t.id" class="theme-item" :class="{ on: closure.themes.includes(t.id) }">
                  <span class="box" aria-hidden="true">{{ closure.themes.includes(t.id) ? '☑' : '☐' }}</span>{{ t.content }}
                </div>
              </div>
            </div>
          </section>
          <section v-for="f in TEXT_FIELDS" :key="f.key">
            <h3>{{ f.label }}</h3>
            <p class="prewrap">{{ closure[f.key] || '—' }}</p>
          </section>
        </div>
      </n-card>
    </n-spin>
  </div>
</template>

<style scoped>
.back { display: inline-flex; align-items: center; gap: 4px; color: var(--c-sage); text-decoration: none; }
.back:hover { text-decoration: underline; }
.sheet-title { text-align: center; font-size: 18px; margin: 0 0 12px; }
.summary {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px 20px;
  padding: 12px 16px; background: var(--c-sage-soft); border-radius: 10px; margin-bottom: 20px;
}
.summary .wide { grid-column: span 2; }
.summary .k { color: var(--c-ink-muted); font-size: 12px; margin-right: 8px; }
.gap { margin-bottom: 16px; }
.theme-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px 20px; width: 100%; }
.theme-group { border: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.theme-group legend, .theme-group .legend { font-weight: 500; color: var(--c-ink-soft); margin-bottom: 4px; padding: 0; }
.view section { margin-bottom: 18px; }
.view h3 { font-size: 14px; font-weight: 600; color: var(--c-ink-soft); margin: 0 0 6px; padding-bottom: 4px; border-bottom: 1px solid var(--c-line); }
.view p { margin: 0; }
.theme-item { color: var(--c-ink-muted); }
.theme-item.on { color: var(--c-ink); font-weight: 500; }
.box { margin-right: 4px; }
@media (max-width: 900px) {
  .summary, .theme-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media print {
  .sheet { box-shadow: none !important; border: none !important; }
  .summary { background: none; border: 1px solid #999; border-radius: 0; }
  .view h3 { border-bottom-color: #999; }
  .view section { break-inside: avoid; }
}
</style>
