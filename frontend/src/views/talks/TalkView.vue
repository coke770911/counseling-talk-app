<script setup>
// @ts-check
/**
 * 晤談紀錄表：/talks/:id
 * - /talks/new?caseId=X[&calendarId=Y]：新增；從行事曆進入時帶 calendarId，晤談日期預設為事件開始時間
 * - /talks/123：檢視；輸入者本人（個案未結案）或 ADMIN 可修改、刪除
 */
import { ref, computed, watch, h, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter, onBeforeRouteLeave, onBeforeRouteUpdate, RouterLink } from 'vue-router'
import {
  NCard, NButton, NForm, NFormItem, NInput, NSelect, NDatePicker, NCheckbox, NCheckboxGroup, NCollapse,
  NCollapseItem, NIcon, NAlert, NSpin, NTag, NSpace, NPopconfirm, useMessage, useDialog
} from 'naive-ui'
import { Printer, Trash, DeviceFloppy, ArrowLeft } from '@vicons/tabler'
import { api, ApiError, errorMessage } from '../../api/client.js'
import { auth, can } from '../../auth.js'
import { lookups } from '../../composables/lookups.js'
import { formatDateTime, formatDate } from '../../utils/format.js'
import LevelBadge from './LevelBadge.vue'
import { deptFull, parseThemeIds } from './types.js'

/** @typedef {import('./types.js').TalkRecord} TalkRecord */
/** @typedef {import('../cases/types.js').CaseRow} CaseRow */
/** @typedef {import('../members/types.js').Member} Member */
/** @typedef {import('../../composables/lookups.js').RefItem} RefItem */
/** @typedef {import('../../composables/lookups.js').ThemeItem} ThemeItem */

/**
 * @typedef {object} TalkForm
 * @property {number | null} keyinDate 毫秒時間戳
 * @property {number | null} refProcessesId
 * @property {number | null} refLevelId
 * @property {number[]} themes
 * @property {string} talkContent
 * @property {string} processPlan
 */

/** @typedef {{ parentId: number, label: string, items: ThemeItem[] }} ThemeGroup */

/** 舊版固定的主題分類名稱（資料表沒有對應的上層主題時使用） */
const GROUP_LABELS = /** @type {Record<number, string>} */ ({ 1: '生活適應', 2: '人際關係', 3: '學校適應', 4: '前程規劃' })
const MAX_TEXT = 3000

const route = useRoute()
const router = useRouter()
const message = useMessage()
const dialog = useDialog()

const isNew = computed(() => route.params.id === 'new')

const loading = ref(false)
const loadError = ref('')
const saving = ref(false)
const deleting = ref(false)
const formError = ref('')
/** @type {import('vue').Ref<Record<string, string>>} */
const fieldErrors = ref({})

/** @type {import('vue').Ref<TalkRecord | null>} */
const record = ref(null)
/** @type {import('vue').Ref<CaseRow | null>} */
const caseInfo = ref(null)
/** @type {import('vue').Ref<Member | null>} */
const member = ref(null)
/** 新增時從行事曆帶入的事件 id */
/** @type {import('vue').Ref<number | null>} */
const calendarId = ref(null)

/** @type {import('vue').Ref<RefItem[]>} */
const levels = ref([])
/** @type {import('vue').Ref<RefItem[]>} */
const processes = ref([])
/** @type {import('vue').Ref<ThemeItem[]>} */
const themes = ref([])

/** @returns {TalkForm} */
function emptyForm () {
  return { keyinDate: Date.now(), refProcessesId: null, refLevelId: null, themes: [], talkContent: '', processPlan: '' }
}

/** @type {import('vue').Ref<TalkForm>} */
const form = ref(emptyForm())
/** 最近一次載入或儲存時的表單內容，用來判斷是否有未儲存的修改 */
const snapshot = ref('')

/** @param {TalkForm} f */
const serialize = (f) => JSON.stringify({ ...f, themes: [...f.themes].sort((a, b) => a - b) })
const dirty = computed(() => snapshot.value !== '' && serialize(form.value) !== snapshot.value)
function markClean () { snapshot.value = serialize(form.value) }

/** 是否可以編輯（新增時由後端判斷是否有權限） */
const canEdit = computed(() => {
  if (isNew.value) return caseInfo.value !== null && !caseInfo.value.isClose
  const r = record.value
  if (r === null) return false
  if (can('talk.manageAll')) return true
  const closed = caseInfo.value?.isClose ?? r.refCase?.isClose ?? false
  return r.keyinUser === auth.user?.account && !closed
})

/** 主題依分類分組（只列出有上層分類的主題） */
const themeGroups = computed(() => {
  /** @type {Map<number, ThemeItem[]>} */
  const map = new Map()
  for (const t of themes.value) {
    // parentId 為 0 或 null 的是上層分類（正式資料為 0）
    if (t.parentId === null || t.parentId === 0) continue
    const list = map.get(t.parentId) ?? []
    list.push(t)
    map.set(t.parentId, list)
  }
  /** @type {ThemeGroup[]} */
  const groups = []
  for (const [parentId, items] of [...map.entries()].sort((a, b) => a[0] - b[0])) {
    const parent = themes.value.find(t => t.id === parentId && (t.parentId === null || t.parentId === 0))
    groups.push({ parentId, label: parent?.content ?? GROUP_LABELS[parentId] ?? `分類 ${parentId}`, items })
  }
  return groups
})

const selectedThemeNames = computed(() => {
  const set = new Set(form.value.themes)
  return themes.value.filter(t => set.has(t.id)).map(t => t.content)
})

const processOptions = computed(() => processes.value.map(p => ({ label: p.content, value: p.id })))
const levelOptions = computed(() => levels.value.map(l => ({ label: l.content, value: l.id, color: l.colorValue ?? null })))
const currentLevel = computed(() => levels.value.find(l => l.id === form.value.refLevelId) ?? null)
const currentProcess = computed(() => processes.value.find(p => p.id === form.value.refProcessesId) ?? null)

/**
 * 下拉選單顯示危機評估的顏色
 * @param {import('naive-ui').SelectOption} option
 */
function renderLevelLabel (option) {
  const color = typeof option.color === 'string' ? option.color : null
  return h(LevelBadge, { label: String(option.label ?? ''), color })
}

/** 頁首摘要顯示的個案資料（優先用 /cases/:id，沒有權限時退回紀錄內含的個案摘要） */
const caseBrief = computed(() => {
  const c = caseInfo.value
  if (c !== null) return c
  return record.value?.refCase ?? null
})

/**
 * 解析查詢參數中的正整數
 * @param {unknown} v
 * @returns {number | null}
 */
function positiveInt (v) {
  const n = Number(v)
  return Number.isInteger(n) && n > 0 ? n : null
}

/**
 * 讀取個案與學生基本資料（取不到學生資料時不影響紀錄操作）
 * @param {number} id
 * @param {boolean} required 新增時個案必須存在
 */
async function loadCase (id, required) {
  try {
    const { data } = await api.get(`/cases/${id}`)
    caseInfo.value = /** @type {CaseRow} */ (data)
  } catch (err) {
    if (required) throw err
    caseInfo.value = null
  }
  const uid = caseInfo.value?.memberUid ?? record.value?.refCase?.memberUid
  if (!uid) return
  try {
    const { data } = await api.get(`/members/${encodeURIComponent(uid)}`)
    member.value = /** @type {Member} */ (data)
  } catch {
    member.value = null
  }
}

async function load () {
  loading.value = true
  loadError.value = ''
  formError.value = ''
  fieldErrors.value = {}
  record.value = null
  caseInfo.value = null
  member.value = null
  calendarId.value = null
  snapshot.value = ''
  try {
    const [lv, pr, th] = await Promise.all([lookups.levels(), lookups.processes(), lookups.themes()])
    levels.value = lv
    processes.value = pr
    themes.value = th

    if (isNew.value) {
      const caseId = positiveInt(route.query.caseId)
      if (caseId === null) {
        loadError.value = '缺少個案編號，請從「個案追蹤」或行事曆進入新增晤談紀錄。'
        return
      }
      await loadCase(caseId, true)
      const f = emptyForm()
      const evId = positiveInt(route.query.calendarId)
      if (evId !== null) {
        calendarId.value = evId
        try {
          const { data } = await api.get(`/events/${evId}`)
          const ev = /** @type {{ start: string, caserecordId: number | null }} */ (data)
          const t = new Date(ev.start).getTime()
          if (!Number.isNaN(t)) f.keyinDate = t
          if (ev.caserecordId !== caseId) calendarId.value = null
        } catch {
          // 事件讀不到（已刪除或無權限）就不連結，晤談日期維持現在
          calendarId.value = null
        }
      }
      form.value = f
      const loadedCase = /** @type {CaseRow | null} */ (caseInfo.value)
      if (loadedCase?.isClose) formError.value = '個案已結案，無法新增晤談紀錄。'
    } else {
      const id = positiveInt(route.params.id)
      if (id === null) {
        loadError.value = '找不到晤談紀錄。'
        return
      }
      const { data } = await api.get(`/talk-records/${id}`)
      const r = /** @type {TalkRecord} */ (data)
      record.value = r
      await loadCase(r.caseId, false)
      form.value = {
        keyinDate: new Date(r.keyinDate).getTime(),
        refProcessesId: r.refProcessesId,
        refLevelId: r.refLevelId,
        themes: parseThemeIds(r.refTheme),
        talkContent: r.talkContent ?? '',
        processPlan: r.processPlan ?? ''
      }
    }
    markClean()
  } catch (err) {
    loadError.value = err instanceof ApiError && err.status === 404
      ? (isNew.value ? '找不到個案，或沒有權限存取。' : '找不到晤談紀錄，或沒有權限存取。')
      : errorMessage(err, '無法讀取晤談紀錄')
  } finally {
    loading.value = false
  }
}

watch(() => [route.params.id, route.query.caseId, route.query.calendarId], () => { void load() }, { immediate: true })

/** 前端先檢查必填欄位 @returns {boolean} */
function validate () {
  /** @type {Record<string, string>} */
  const errs = {}
  const f = form.value
  if (f.keyinDate === null) errs.keyinDate = '請選擇晤談日期'
  if (f.refProcessesId === null) errs.refProcessesId = '請選擇處理方式'
  if (f.refLevelId === null) errs.refLevelId = '請選擇危機評估'
  if (f.themes.length === 0) errs.themes = '至少選擇一個主題'
  if (f.talkContent.length > MAX_TEXT) errs.talkContent = `最多 ${MAX_TEXT} 字`
  if (f.processPlan.length > MAX_TEXT) errs.processPlan = `最多 ${MAX_TEXT} 字`
  fieldErrors.value = errs
  return Object.keys(errs).length === 0
}

/**
 * 顯示後端錯誤：422 的欄位錯誤放到對應欄位，其餘顯示在表單上方
 * @param {unknown} err
 */
function showError (err) {
  if (err instanceof ApiError && err.status === 422 && Object.keys(err.errors).length > 0) {
    fieldErrors.value = { ...err.errors }
    formError.value = '資料驗證失敗，請檢查標示的欄位。'
    return
  }
  formError.value = errorMessage(err)
}

/** 送出（Enter 不會送出：textarea 換行；送出只由按鈕的 form submit 觸發） */
async function onSubmit () {
  if (saving.value || deleting.value || !canEdit.value) return
  formError.value = ''
  if (!validate()) return
  const f = form.value
  const body = {
    keyinDate: new Date(/** @type {number} */ (f.keyinDate)).toISOString(),
    refProcessesId: f.refProcessesId,
    refLevelId: f.refLevelId,
    themes: f.themes,
    talkContent: f.talkContent,
    processPlan: f.processPlan
  }
  saving.value = true
  try {
    if (isNew.value) {
      const caseId = caseInfo.value?.id
      if (caseId === undefined) return
      const { data } = await api.post(`/cases/${caseId}/talk-records`, calendarId.value === null ? body : { ...body, calendarId: calendarId.value })
      const created = /** @type {TalkRecord} */ (data)
      markClean()
      message.success('已建立晤談紀錄')
      await router.replace(`/talks/${created.id}`)
    } else if (record.value !== null) {
      const { data } = await api.patch(`/talk-records/${record.value.id}`, body)
      record.value = /** @type {TalkRecord} */ (data)
      markClean()
      message.success('已更新晤談紀錄')
    }
  } catch (err) {
    showError(err)
  } finally {
    saving.value = false
  }
}

async function onDelete () {
  if (deleting.value || saving.value || record.value === null) return
  deleting.value = true
  const caseId = record.value.caseId
  try {
    await api.del(`/talk-records/${record.value.id}`)
    snapshot.value = ''
    message.success('已刪除晤談紀錄')
    await router.replace({ path: '/talks', query: { caseId: String(caseId) } })
  } catch (err) {
    message.error(errorMessage(err))
  } finally {
    deleting.value = false
  }
}

function onPrint () {
  window.print()
}

// ---- 離開頁面前確認未儲存的修改 ----
/** @returns {Promise<boolean>} */
function confirmLeave () {
  return new Promise((resolve) => {
    let done = false
    /** @param {boolean} v */
    const finish = (v) => { if (!done) { done = true; resolve(v) } }
    dialog.warning({
      title: '尚未儲存',
      content: '晤談紀錄有尚未儲存的修改，確定要離開嗎？',
      positiveText: '離開',
      negativeText: '留在此頁',
      onPositiveClick: () => finish(true),
      onNegativeClick: () => finish(false),
      onClose: () => finish(false),
      onMaskClick: () => finish(false),
      onAfterLeave: () => finish(false)
    })
  })
}

onBeforeRouteLeave(async () => {
  if (!dirty.value || saving.value) return true
  return confirmLeave()
})
onBeforeRouteUpdate(async () => {
  if (!dirty.value || saving.value) return true
  return confirmLeave()
})

/** @param {BeforeUnloadEvent} e */
function onBeforeUnload (e) {
  if (dirty.value) e.preventDefault()
}
onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))

/**
 * 欄位錯誤狀態
 * @param {string} key
 * @returns {'error' | undefined}
 */
const status = (key) => (fieldErrors.value[key] ? 'error' : undefined)

/** @param {boolean | null | undefined} v */
const yesNo = (v) => (v ? '是' : '否')
</script>

<template>
  <div class="page talk-page">
    <div class="page-head no-print">
      <div>
        <h1>{{ isNew ? '新增晤談紀錄' : '晤談紀錄表' }}</h1>
        <div v-if="caseBrief" class="sub">
          個案 #{{ caseBrief.id }}
          <router-link :to="{ path: '/talks', query: { caseId: String(caseBrief.id) } }" class="link">此個案的所有紀錄</router-link>
        </div>
      </div>
      <n-space>
        <n-button attr-type="button" quaternary @click="router.back()">
          <template #icon><n-icon><arrow-left /></n-icon></template>
          返回
        </n-button>
        <n-button v-if="!isNew && record" attr-type="button" secondary @click="onPrint">
          <template #icon><n-icon><printer /></n-icon></template>
          列印
        </n-button>
      </n-space>
    </div>

    <n-spin :show="loading">
      <n-alert v-if="loadError" type="error" :show-icon="false" class="no-print">{{ loadError }}</n-alert>

      <n-card v-else-if="caseBrief" class="card-soft sheet" :bordered="false">
        <!-- 列印時的標題 -->
        <h2 class="print-only print-title">亞東科技大學諮商中心諮商服務紀錄表</h2>

        <!-- 個案摘要 -->
        <div class="summary">
          <div><span class="k">學號</span>{{ caseBrief.memberUid }}</div>
          <div><span class="k">姓名</span>{{ caseBrief.memberName }}</div>
          <div class="wide"><span class="k">系級</span>{{ deptFull(caseBrief) }}</div>
          <div><span class="k">個案來源</span>{{ caseInfo?.refSource?.content ?? '—' }}</div>
          <div><span class="k">身分</span>{{ caseInfo?.refIdentity?.content ?? '—' }}</div>
          <div><span class="k">個管員</span>{{ caseInfo?.refcaseManage?.username ?? '無' }}</div>
          <div><span class="k">會談心理師</span>{{ caseInfo?.refcaseAssign?.username ?? '無' }}</div>
          <div v-if="record"><span class="k">紀錄者</span>{{ record.refkeyinUser?.username ?? record.keyinUser }}</div>
          <div v-if="caseBrief.isClose"><n-tag size="small" :bordered="false">已結案</n-tag></div>
        </div>

        <n-collapse v-if="member" class="no-print member-collapse">
          <n-collapse-item :title="`${member.uid} ${member.name} 基本資料`" name="member">
            <div class="member-grid">
              <div><span class="k">出生年月日</span>{{ member.birthday ?? '' }}</div>
              <div><span class="k">性別</span>{{ member.sex ?? '' }}</div>
              <div><span class="k">年齡</span>{{ member.age ?? '' }}</div>
              <div><span class="k">婚姻狀況</span>{{ member.marry ? '已婚' : '未婚' }}</div>
              <div><span class="k">行動電話</span>{{ member.mobile ?? '' }}</div>
              <div><span class="k">市內電話</span>{{ member.tel ?? '' }}</div>
              <div><span class="k">E-Mail</span>{{ member.email ?? '' }}</div>
              <div><span class="k">可表明輔導中心</span>{{ yesNo(member.isContact) }}</div>
              <div class="wide"><span class="k">住宿地址</span>{{ member.address ?? '' }}</div>
              <div class="wide"><span class="k">戶籍地址</span>{{ member.regaddress ?? '' }}</div>
              <div><span class="k">緊急聯絡人</span>{{ member.contactName ?? '' }}（{{ member.contactRelation ?? '' }}）</div>
              <div><span class="k">聯絡人電話</span>{{ member.contactTel ?? '' }}</div>
              <div><span class="k">聯絡人手機</span>{{ member.contactPhone ?? '' }}</div>
              <div><router-link :to="`/members/${encodeURIComponent(member.uid)}`" class="link">開啟基本資料</router-link></div>
            </div>
          </n-collapse-item>
        </n-collapse>

        <n-alert v-if="formError" type="error" :show-icon="false" class="no-print" style="margin: 12px 0" aria-live="assertive">{{ formError }}</n-alert>

        <!-- 編輯表單 -->
        <n-form v-if="canEdit" class="no-print" label-placement="top" :show-require-mark="true" @submit.prevent="onSubmit">
          <div class="row3">
            <n-form-item label="晤談日期" required :feedback="fieldErrors.keyinDate" :validation-status="status('keyinDate')">
              <n-date-picker v-model:value="form.keyinDate" type="datetime" format="yyyy-MM-dd HH:mm" style="width: 100%" :disabled="saving" />
            </n-form-item>
            <n-form-item label="處理方式" required :feedback="fieldErrors.refProcessesId" :validation-status="status('refProcessesId')">
              <n-select v-model:value="form.refProcessesId" :options="processOptions" placeholder="請選擇" :disabled="saving" />
            </n-form-item>
            <n-form-item label="危機評估" required :feedback="fieldErrors.refLevelId" :validation-status="status('refLevelId')">
              <n-select v-model:value="form.refLevelId" :options="levelOptions" :render-label="renderLevelLabel" placeholder="請選擇" :disabled="saving" />
            </n-form-item>
          </div>

          <n-form-item label="會談主題" required :feedback="fieldErrors.themes" :validation-status="status('themes')">
            <n-checkbox-group v-model:value="form.themes" :disabled="saving" style="width: 100%">
              <div class="theme-groups">
                <div v-for="g in themeGroups" :key="g.parentId" class="theme-group">
                  <div class="theme-title">{{ g.label }}</div>
                  <n-checkbox v-for="t in g.items" :key="t.id" :value="t.id" :label="t.content" />
                </div>
              </div>
            </n-checkbox-group>
          </n-form-item>

          <n-form-item label="會談內容" :feedback="fieldErrors.talkContent" :validation-status="status('talkContent')">
            <n-input v-model:value="form.talkContent" type="textarea" :maxlength="MAX_TEXT" show-count :autosize="{ minRows: 8, maxRows: 24 }" :disabled="saving" />
          </n-form-item>
          <n-form-item label="評估、處遇及未來計畫" :feedback="fieldErrors.processPlan" :validation-status="status('processPlan')">
            <n-input v-model:value="form.processPlan" type="textarea" :maxlength="MAX_TEXT" show-count :autosize="{ minRows: 8, maxRows: 24 }" :disabled="saving" />
          </n-form-item>

          <div class="actions">
            <span v-if="record" class="muted meta">建立 {{ formatDateTime(record.createdAt) }} · 最後更新 {{ formatDateTime(record.updatedAt) }}</span>
            <span v-else-if="calendarId !== null" class="muted meta">由行事曆事件 #{{ calendarId }} 建立，送出後會標記該事件已填紀錄</span>
            <n-space>
              <n-popconfirm v-if="!isNew && record" positive-text="刪除" negative-text="取消" @positive-click="onDelete">
                <template #trigger>
                  <n-button attr-type="button" type="error" quaternary :loading="deleting" :disabled="saving || deleting">
                    <template #icon><n-icon><trash /></n-icon></template>
                    刪除
                  </n-button>
                </template>
                確定要刪除這筆晤談紀錄嗎？
              </n-popconfirm>
              <n-button attr-type="submit" type="primary" :loading="saving" :disabled="saving || deleting || (!isNew && !dirty)">
                <template #icon><n-icon><device-floppy /></n-icon></template>
                {{ isNew ? '送出晤談紀錄' : '儲存修改' }}
              </n-button>
            </n-space>
          </div>
        </n-form>

        <!-- 唯讀檢視（不可編輯時直接顯示；可編輯時只在列印出現） -->
        <div :class="['readonly', { 'print-only': canEdit }]">
          <div class="row3 ro-row">
            <div><span class="k">晤談日期</span>{{ formatDateTime(form.keyinDate) }}</div>
            <div><span class="k">處理方式</span>{{ currentProcess?.content ?? '' }}</div>
            <div><span class="k">危機評估</span><level-badge :label="currentLevel?.content ?? ''" :color="currentLevel?.colorValue ?? null" /></div>
          </div>
          <h3>會談主題</h3>
          <div class="theme-tags">
            <n-tag v-for="name in selectedThemeNames" :key="name" size="small" :bordered="false">{{ name }}</n-tag>
            <span v-if="selectedThemeNames.length === 0" class="muted">（未選擇）</span>
          </div>
          <h3>會談內容</h3>
          <div class="prewrap text-box">{{ form.talkContent }}</div>
          <h3>評估、處遇及未來計畫</h3>
          <div class="prewrap text-box">{{ form.processPlan }}</div>
          <div v-if="record" class="muted meta print-meta">
            紀錄者：{{ record.refkeyinUser?.username ?? record.keyinUser }} · 列印日期：{{ formatDate(new Date()) }}
          </div>
        </div>
      </n-card>
    </n-spin>
  </div>
</template>

<style scoped>
.talk-page { max-width: 1080px; }
.link { color: var(--c-sage); margin-left: 8px; }
.summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--c-line);
}
.summary .wide { grid-column: span 2; }
.k {
  color: var(--c-ink-muted);
  font-size: 13px;
  margin-right: 8px;
}
.member-collapse { margin: 12px 0 4px; }
.member-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px 16px;
}
.member-grid .wide { grid-column: span 2; }
.row3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0 16px;
  margin-top: 16px;
}
.theme-groups {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px 16px;
  width: 100%;
}
.theme-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--c-sage-soft);
}
.theme-title {
  font-weight: 600;
  font-size: 13px;
  color: var(--c-ink-soft);
}
.actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.meta { font-size: 13px; }
.readonly h3 {
  font-size: 15px;
  margin: 18px 0 8px;
}
.ro-row > div { display: flex; align-items: center; }
.theme-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.text-box {
  min-height: 48px;
  padding: 10px 12px;
  border: 1px solid var(--c-line);
  border-radius: 10px;
  line-height: 1.7;
}
.print-meta { margin-top: 16px; text-align: right; }
.print-title { text-align: center; margin: 0 0 12px; }

@media (max-width: 900px) {
  .summary, .member-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .row3 { grid-template-columns: 1fr; }
  .theme-groups { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media print {
  .summary { grid-template-columns: repeat(4, minmax(0, 1fr)); font-size: 12px; }
  .row3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .text-box { border-radius: 0; break-inside: auto; }
}
</style>
