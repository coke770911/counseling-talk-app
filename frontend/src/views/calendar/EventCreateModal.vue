<script setup>
// @ts-check
/**
 * 新增行事曆事件（選取時段後開啟）
 */
import { ref, computed, watch } from 'vue'
import { NModal, NCard, NForm, NFormItem, NInput, NSelect, NSwitch, NInputNumber, NButton, NSpace, NAlert, useMessage } from 'naive-ui'
import { api, errorMessage } from '../../api/client.js'
import { lookups } from '../../composables/lookups.js'
import { formatDateTime, formatDate } from '../../utils/format.js'

/**
 * @typedef {object} Selection 選取的時段
 * @property {Date} start
 * @property {Date} end
 * @property {boolean} allDay
 * @property {number | null} roomId
 */

/**
 * @typedef {object} CaseOption
 * @property {number} id
 * @property {string} memberUid
 * @property {string | null} memberName
 * @property {string | null} caseAssign
 * @property {{ username: string } | null} [refcaseAssign]
 */

const show = defineModel('show', { type: Boolean, default: false })
const props = defineProps({
  selection: { type: /** @type {import('vue').PropType<Selection | null>} */ (Object), default: null },
  rooms: { type: /** @type {import('vue').PropType<{ id: number, title: string }[]>} */ (Array), required: true }
})
const emit = defineEmits(['created'])
const message = useMessage()

const title = ref('')
const content = ref('')
/** @type {import('vue').Ref<number | null>} */
const caserecordId = ref(null)
/** @type {import('vue').Ref<string | null>} */
const caseAssign = ref(null)
/** @type {import('vue').Ref<number | null>} */
const roomId = ref(null)
const allDay = ref(false)
/** @type {import('vue').Ref<number | null>} */
const weekrepeat = ref(0)
const loading = ref(false)
const optionsLoading = ref(false)
const error = ref('')

/** @type {import('vue').Ref<{ label: string, value: number, assign: string | null }[]>} */
const caseOptions = ref([])
/** @type {import('vue').Ref<{ label: string, value: string }[]>} */
const staffOptions = ref([])

const roomOptions = computed(() => props.rooms.map(r => ({ label: r.title, value: r.id })))

const timeText = computed(() => {
  const s = props.selection
  if (s === null) return ''
  if (allDay.value) {
    // 全天：FullCalendar 的 end 為隔天 00:00（不含）
    const last = new Date(s.end.getTime() - 1)
    const a = formatDate(s.start)
    const b = formatDate(last)
    return a === b ? `${a}（全天）` : `${a} 至 ${b}（全天）`
  }
  return `${formatDateTime(s.start)} 至 ${formatDateTime(s.end).slice(11)}`
})

async function loadOptions () {
  optionsLoading.value = true
  try {
    const [cases, staff] = await Promise.all([
      api.get('/cases', { params: { status: 'open' } }).then(r => /** @type {CaseOption[]} */ (r.data)),
      lookups.staff()
    ])
    caseOptions.value = cases.map(c => ({
      label: `${c.memberUid} ${c.memberName ?? ''}${c.refcaseAssign?.username ? `（${c.refcaseAssign.username}）` : ''}`,
      value: c.id,
      assign: c.caseAssign
    }))
    staffOptions.value = staff.map(s => ({ label: `${s.username} ${s.UserAuth?.titleName ?? ''}`.trim(), value: s.account }))
  } catch (err) {
    message.error(errorMessage(err, '無法載入個案或人員清單'))
  } finally {
    optionsLoading.value = false
  }
}

watch(show, (v) => {
  if (!v) return
  title.value = ''
  content.value = ''
  caserecordId.value = null
  caseAssign.value = null
  roomId.value = props.selection?.roomId ?? null
  allDay.value = props.selection?.allDay ?? false
  weekrepeat.value = 0
  error.value = ''
  void loadOptions()
})

// 選了個案時，若尚未指定心理師，帶入該個案目前的心理師
watch(caserecordId, (v) => {
  if (v === null || caseAssign.value !== null) return
  const c = caseOptions.value.find(o => o.value === v)
  if (c?.assign) caseAssign.value = c.assign
})

async function onSubmit () {
  if (loading.value) return
  const s = props.selection
  if (s === null) return
  error.value = ''
  if (title.value.trim() === '') { error.value = '請輸入事件標題。'; return }
  loading.value = true
  try {
    await api.post('/events', {
      title: title.value.trim(),
      content: content.value,
      start: s.start.toISOString(),
      end: s.end.toISOString(),
      allDay: allDay.value,
      caserecordId: caserecordId.value,
      caseAssign: caseAssign.value ?? '',
      roomId: roomId.value,
      weekrepeat: weekrepeat.value ?? 0
    })
    message.success('已新增事件')
    show.value = false
    emit('created')
  } catch (err) {
    error.value = errorMessage(err)
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <n-modal v-model:show="show" :mask-closable="!loading">
    <n-card title="新增事件" style="width: min(520px, 94vw)" :bordered="false" role="dialog" aria-modal="true">
      <form @submit.prevent="onSubmit">
        <p class="time">{{ timeText }}</p>
        <n-form label-placement="top" :disabled="loading">
          <n-form-item label="事件標題" required>
            <n-input v-model:value="title" :maxlength="200" placeholder="例如：個別晤談" />
          </n-form-item>
          <n-form-item label="備註內容">
            <n-input v-model:value="content" type="textarea" :maxlength="255" show-count :autosize="{ minRows: 2, maxRows: 5 }" />
          </n-form-item>
          <n-form-item label="個案">
            <n-select
              v-model:value="caserecordId"
              :options="caseOptions"
              :loading="optionsLoading"
              filterable
              clearable
              placeholder="搜尋學號或姓名（可不選）"
            />
          </n-form-item>
          <div class="grid">
            <n-form-item label="指派心理師">
              <n-select v-model:value="caseAssign" :options="staffOptions" :loading="optionsLoading" filterable clearable placeholder="無" />
            </n-form-item>
            <n-form-item label="使用空間">
              <n-select v-model:value="roomId" :options="roomOptions" clearable placeholder="無" />
            </n-form-item>
            <n-form-item label="每週重複（週）">
              <n-input-number v-model:value="weekrepeat" :min="0" :max="52" :precision="0" style="width: 100%" />
            </n-form-item>
            <n-form-item label="全天">
              <n-switch v-model:value="allDay" />
            </n-form-item>
          </div>
        </n-form>
        <p v-if="(weekrepeat ?? 0) > 0" class="muted hint">將建立 {{ (weekrepeat ?? 0) + 1 }} 筆事件（每週同一時間）。</p>
        <n-alert v-if="error" type="error" :show-icon="false" class="err">{{ error }}</n-alert>
        <n-space justify="end">
          <n-button attr-type="button" :disabled="loading" @click="show = false">取消</n-button>
          <n-button attr-type="submit" type="primary" :loading="loading" :disabled="loading">新增</n-button>
        </n-space>
      </form>
    </n-card>
  </n-modal>
</template>

<style scoped>
.time { margin: 0 0 16px; padding: 10px 14px; border-radius: 10px; background: var(--c-sage-soft); color: var(--c-ink); font-size: 14px; }
.grid { display: grid; grid-template-columns: 1fr 1fr; column-gap: 16px; }
.hint { margin: -4px 0 12px; font-size: 13px; }
.err { margin-bottom: 16px; }
@media (max-width: 520px) { .grid { grid-template-columns: 1fr; } }
</style>
