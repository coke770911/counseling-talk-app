<script setup>
// @ts-check
/**
 * 安排學生預約：自動帶入學生與個案資料，選心理師、時間、空間後排入行事曆。
 * 沒有未結案個案時，會一併建立基本資料與個案；已有個案時沿用。
 */
import { ref, computed, watch } from 'vue'
import {
  NModal, NCard, NSpin, NForm, NFormItem, NInput, NSelect, NDatePicker, NButton, NSpace, NAlert, NDescriptions, NDescriptionsItem,
  useDialog, useMessage
} from 'naive-ui'
import { api, ApiError, errorMessage } from '../../api/client.js'
import { auth } from '../../auth.js'
import { lookups, toOptions } from '../../composables/lookups.js'
import { formatDateTime, isoToTs, tsToIso } from '../../utils/format.js'

/** @typedef {import('./types.js').IntakeDetail} IntakeDetail */

const show = defineModel('show', { type: Boolean, default: false })
const props = defineProps({
  requestId: { type: /** @type {import('vue').PropType<number | null>} */ (Number), default: null },
  rooms: { type: /** @type {import('vue').PropType<{ id: number, title: string }[]>} */ (Array), required: true }
})
const emit = defineEmits(['handled'])
const message = useMessage()
const dialog = useDialog()

/** 新個案的預設值（依名稱尋找，找不到就由使用者自己選） */
const DEFAULT_SOURCE = '網路預約'
const DEFAULT_IDENTITY = '一般個案'

/** @type {import('vue').Ref<IntakeDetail | null>} */
const detail = ref(null)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
/** @type {import('vue').Ref<Record<string, string>>} */
const fieldErrors = ref({})

const title = ref('')
const content = ref('')
/** @type {import('vue').Ref<number | null>} */
const start = ref(null)
/** @type {import('vue').Ref<number | null>} */
const end = ref(null)
/** @type {import('vue').Ref<string | null>} */
const caseAssign = ref(null)
/** @type {import('vue').Ref<string | null>} */
const caseManage = ref(null)
/** @type {import('vue').Ref<number | null>} */
const roomId = ref(null)
/** @type {import('vue').Ref<number | null>} */
const memberIdentity = ref(null)
/** @type {import('vue').Ref<number | null>} */
const memberSource = ref(null)

/** @type {import('vue').Ref<{ label: string, value: string }[]>} */
const staffOptions = ref([])
/** @type {import('vue').Ref<{ label: string, value: number }[]>} */
const identityOptions = ref([])
/** @type {import('vue').Ref<{ label: string, value: number }[]>} */
const sourceOptions = ref([])
const roomOptions = computed(() => props.rooms.map(r => ({ label: r.title, value: r.id })))

const pending = computed(() => detail.value?.request.status === 'pending')
const reassigning = computed(() => {
  const current = detail.value?.openCase?.caseAssign ?? ''
  return current !== '' && caseAssign.value !== null && caseAssign.value !== current
})
const deptText = computed(() => {
  const s = detail.value?.student ?? null
  return s === null ? '' : `${s.dept ?? ''}${s.grade ?? ''}${s.class ?? ''}`
})

/**
 * 14:00 至 15:00；跨日時顯示完整日期
 * @param {{ start: string, end: string }} t
 * @returns {string}
 */
function slotText (t) {
  const a = formatDateTime(t.start)
  const b = formatDateTime(t.end)
  return `${a} 至 ${a.slice(0, 10) === b.slice(0, 10) ? b.slice(11) : b}`
}

/** @param {{ start: string, end: string }} t */
function useSlot (t) {
  start.value = isoToTs(t.start)
  end.value = isoToTs(t.end)
}

/**
 * 改開始時間時，結束時間跟著平移，長度不變
 * @param {number | null} v
 */
function onStart (v) {
  if (v !== null && start.value !== null && end.value !== null) end.value = v + (end.value - start.value)
  start.value = v
}

watch(show, async (v) => {
  if (!v || props.requestId === null) return
  detail.value = null
  error.value = ''
  fieldErrors.value = {}
  title.value = '初談'
  content.value = ''
  start.value = null
  end.value = null
  roomId.value = null
  caseAssign.value = null
  loading.value = true
  try {
    const [res, staff, identities, sources] = await Promise.all([
      api.get(`/intake-requests/${props.requestId}`), lookups.staff(), lookups.identities(), lookups.sources()
    ])
    const d = /** @type {IntakeDetail} */ (res.data)
    detail.value = d
    staffOptions.value = staff.map(s => ({ label: `${s.username} ${s.UserAuth?.titleName ?? ''}`.trim(), value: s.account }))
    identityOptions.value = toOptions(identities)
    sourceOptions.value = toOptions(sources)
    memberIdentity.value = identities.find(i => i.content === DEFAULT_IDENTITY)?.id ?? null
    memberSource.value = sources.find(i => i.content === DEFAULT_SOURCE)?.id ?? null
    const me = auth.user?.account ?? null
    caseManage.value = staff.some(s => s.account === me) ? me : null
    const current = d.openCase?.caseAssign ?? null
    caseAssign.value = staff.some(s => s.account === current) ? current : null
    if (d.request.preferredTimes.length > 0) useSlot(d.request.preferredTimes[0])
  } catch (err) {
    message.error(errorMessage(err, '無法讀取學生預約'))
    show.value = false
  } finally {
    loading.value = false
  }
}, { immediate: true }) // 由通知連結進入時，掛載當下就已經是開啟狀態

async function onSubmit () {
  if (saving.value || loading.value) return
  const d = detail.value
  if (d === null || !pending.value) return
  error.value = ''
  /** @type {Record<string, string>} */
  const errs = {}
  if (title.value.trim() === '') errs.title = '請輸入標題'
  if (start.value === null) errs.start = '請選擇開始時間'
  if (end.value === null) errs.end = '請選擇結束時間'
  else if (start.value !== null && end.value <= start.value) errs.end = '結束時間必須晚於開始時間'
  if (caseAssign.value === null) errs.caseAssign = '請選擇心理師'
  if (d.openCase === null) {
    if (memberIdentity.value === null) errs.memberIdentity = '請選擇個案身份'
    if (memberSource.value === null) errs.memberSource = '請選擇個案來源'
    if (caseManage.value === null) errs.caseManage = '請選擇個管員'
  }
  fieldErrors.value = errs
  if (Object.keys(errs).length > 0) return
  saving.value = true
  try {
    const startIso = tsToIso(start.value)
    await api.post(`/intake-requests/${d.request.id}/schedule`, {
      title: title.value.trim(),
      content: content.value,
      start: startIso,
      end: tsToIso(end.value),
      caseAssign: caseAssign.value,
      roomId: roomId.value,
      ...(d.openCase === null
        ? { memberIdentity: memberIdentity.value, memberSource: memberSource.value, caseManage: caseManage.value }
        : {})
    })
    if (roomId.value === null) message.success('已安排。這筆沒有選空間，請切換到「週」或「月」檢視查看', { duration: 6000 })
    else message.success('已安排，並排入行事曆')
    show.value = false
    emit('handled', startIso)
  } catch (err) {
    error.value = errorMessage(err)
    // 已被其他人處理：更新清單
    if (err instanceof ApiError && err.status === 409) emit('handled', null)
  } finally {
    saving.value = false
  }
}

function onCancelRequest () {
  const d = detail.value
  if (d === null || saving.value) return
  dialog.warning({
    title: '取消預約',
    content: `確定要取消「${d.request.memberName}」的預約嗎？取消後會從待安排清單移除，系統不會通知學生。`,
    positiveText: '取消這筆預約',
    negativeText: '返回',
    onPositiveClick: async () => {
      if (saving.value) return
      saving.value = true
      try {
        await api.post(`/intake-requests/${d.request.id}/cancel`)
        message.success('已取消預約')
        show.value = false
        emit('handled', null)
      } catch (err) {
        error.value = errorMessage(err)
        if (err instanceof ApiError && err.status === 409) emit('handled', null)
      } finally {
        saving.value = false
      }
    }
  })
}

/** @param {string} key @returns {'error' | undefined} */
const status = (key) => fieldErrors.value[key] ? 'error' : undefined
</script>

<template>
  <n-modal v-model:show="show" :mask-closable="!saving">
    <n-card title="安排學生預約" style="width: min(680px, 94vw)" :bordered="false" role="dialog" aria-modal="true">
      <n-spin :show="loading">
        <form v-if="detail" @submit.prevent="onSubmit">
          <n-descriptions :column="1" label-placement="left" size="small" class="info">
            <n-descriptions-item label="學生">{{ detail.request.memberName }}（{{ detail.request.memberUid }}）{{ detail.request.unitName ?? '' }}</n-descriptions-item>
            <n-descriptions-item v-if="deptText" label="系級班級">{{ deptText }}</n-descriptions-item>
            <n-descriptions-item label="聯絡手機">{{ detail.request.mobile }}</n-descriptions-item>
            <n-descriptions-item label="預約項目">{{ detail.request.services.join('、') }}</n-descriptions-item>
            <n-descriptions-item v-if="detail.request.topics.length > 0" label="想探討的主題">{{ detail.request.topics.join('、') }}</n-descriptions-item>
            <n-descriptions-item v-if="detail.request.tests.length > 0" label="想嘗試的測驗">{{ detail.request.tests.join('、') }}</n-descriptions-item>
          </n-descriptions>

          <n-alert v-if="!pending" type="info" :show-icon="false" class="gap">這筆預約{{ detail.request.status === 'scheduled' ? '已安排' : '已取消' }}。</n-alert>
          <template v-else>
            <n-alert v-if="detail.openCase" type="info" :show-icon="false" class="gap">
              這位學生已有未結案的個案（來源：{{ detail.openCase.refSource?.content ?? '—' }}，心理師：{{ detail.openCase.refcaseAssign?.username ?? '未指派' }}），會沿用這個個案。
            </n-alert>
            <div class="slots">
              <span class="muted">希望時間</span>
              <n-button v-for="(s, i) in detail.request.preferredTimes" :key="i" attr-type="button" size="small" secondary :disabled="saving" @click="useSlot(s)">{{ slotText(s) }}</n-button>
            </div>
            <n-form label-placement="top" :disabled="saving">
              <div class="grid">
                <n-form-item label="開始時間" required :feedback="fieldErrors.start" :validation-status="status('start')">
                  <n-date-picker :value="start" type="datetime" format="yyyy-MM-dd HH:mm" style="width: 100%" @update:value="onStart" />
                </n-form-item>
                <n-form-item label="結束時間" required :feedback="fieldErrors.end" :validation-status="status('end')">
                  <n-date-picker v-model:value="end" type="datetime" format="yyyy-MM-dd HH:mm" style="width: 100%" />
                </n-form-item>
                <n-form-item label="指派心理師" required :feedback="fieldErrors.caseAssign" :validation-status="status('caseAssign')">
                  <n-select v-model:value="caseAssign" :options="staffOptions" filterable placeholder="請選擇" />
                </n-form-item>
                <n-form-item label="使用空間">
                  <n-select v-model:value="roomId" :options="roomOptions" clearable placeholder="無" />
                </n-form-item>
                <template v-if="detail.openCase === null">
                  <n-form-item label="個案身份" required :feedback="fieldErrors.memberIdentity" :validation-status="status('memberIdentity')">
                    <n-select v-model:value="memberIdentity" :options="identityOptions" placeholder="請選擇" />
                  </n-form-item>
                  <n-form-item label="個案來源" required :feedback="fieldErrors.memberSource" :validation-status="status('memberSource')">
                    <n-select v-model:value="memberSource" :options="sourceOptions" placeholder="請選擇" />
                  </n-form-item>
                  <n-form-item label="個管員" required :feedback="fieldErrors.caseManage" :validation-status="status('caseManage')">
                    <n-select v-model:value="caseManage" :options="staffOptions" filterable placeholder="請選擇" />
                  </n-form-item>
                </template>
                <n-form-item label="行事曆標題" required :feedback="fieldErrors.title" :validation-status="status('title')">
                  <n-input v-model:value="title" :maxlength="200" />
                </n-form-item>
              </div>
              <n-form-item label="備註">
                <n-input v-model:value="content" type="textarea" :maxlength="255" show-count :autosize="{ minRows: 2, maxRows: 4 }" placeholder="行事曆的標題與備註所有登入者都看得到" />
              </n-form-item>
            </n-form>
            <n-alert v-if="reassigning" type="warning" :show-icon="false" class="gap">送出後，這個個案會改派給新選的心理師。</n-alert>
          </template>
          <n-alert v-if="error" type="error" :show-icon="false" class="gap">{{ error }}</n-alert>
          <n-space justify="end">
            <n-button v-if="pending" attr-type="button" type="error" ghost :disabled="saving" @click="onCancelRequest">取消預約</n-button>
            <n-button attr-type="button" :disabled="saving" @click="show = false">關閉</n-button>
            <n-button v-if="pending" attr-type="submit" type="primary" :loading="saving" :disabled="saving">確定安排</n-button>
          </n-space>
        </form>
        <div v-else class="placeholder" />
      </n-spin>
    </n-card>
  </n-modal>
</template>

<style scoped>
.info { margin-bottom: 14px; padding: 12px 14px 4px; border-radius: 10px; background: var(--c-sage-soft); }
.gap { margin-bottom: 14px; }
.slots { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 14px; }
.grid { display: grid; grid-template-columns: 1fr 1fr; column-gap: 16px; }
.placeholder { min-height: 200px; }
@media (max-width: 520px) { .grid { grid-template-columns: 1fr; } }
</style>
