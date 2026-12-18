<script setup>
// @ts-check
/**
 * 事件資訊：顯示內容；有權限可刪除；被指派心理師可從這裡填寫晤談紀錄
 */
import { ref, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { NModal, NCard, NButton, NSpace, NSpin, NDescriptions, NDescriptionsItem, useDialog, useMessage } from 'naive-ui'
import { api, ApiError, errorMessage } from '../../api/client.js'
import { auth } from '../../auth.js'
import { lookups } from '../../composables/lookups.js'
import { formatDateTime, formatDate } from '../../utils/format.js'

/**
 * @typedef {object} EventDto 後端 /api/v1/events 回傳的事件
 * @property {number} id
 * @property {string} title
 * @property {string | null} content
 * @property {string} start
 * @property {string | null} end
 * @property {boolean} allDay
 * @property {number | null} resourceId
 * @property {string | null} color
 * @property {string | null} textColor
 * @property {number | null} caserecordId
 * @property {string | null} caseAssign
 * @property {string} creator
 * @property {boolean} editable
 */

/**
 * @typedef {object} CaseInfo
 * @property {number} id
 * @property {string} memberUid
 * @property {string | null} memberName
 * @property {string | null} [memberDeptFull]
 */

const show = defineModel('show', { type: Boolean, default: false })
const props = defineProps({
  eventId: { type: /** @type {import('vue').PropType<number | null>} */ (Number), default: null },
  rooms: { type: /** @type {import('vue').PropType<{ id: number, title: string }[]>} */ (Array), required: true }
})
const emit = defineEmits(['deleted'])

const router = useRouter()
const dialog = useDialog()
const message = useMessage()

/** @type {import('vue').Ref<EventDto | null>} */
const ev = ref(null)
/** @type {import('vue').Ref<CaseInfo | null>} */
const caseInfo = ref(null)
const assigneeName = ref('')
const loading = ref(false)
const deleting = ref(false)

watch(show, async (v) => {
  if (!v || props.eventId === null) return
  loading.value = true
  ev.value = null
  caseInfo.value = null
  assigneeName.value = ''
  try {
    const { data } = await api.get(`/events/${props.eventId}`)
    const e = /** @type {EventDto} */ (data)
    ev.value = e
    const tasks = []
    if (e.caserecordId !== null) {
      tasks.push(api.get(`/cases/${e.caserecordId}`)
        .then(r => { caseInfo.value = /** @type {CaseInfo} */ (r.data) })
        .catch((/** @type {unknown} */ err) => {
          // 不在自己的個案範圍內：不顯示個案細節
          if (!(err instanceof ApiError && err.status === 404)) throw err
        }))
    }
    if (e.caseAssign !== null) {
      tasks.push(lookups.staff().then(list => {
        assigneeName.value = list.find(s => s.account === e.caseAssign)?.username ?? e.caseAssign ?? ''
      }))
    }
    await Promise.all(tasks)
  } catch (err) {
    message.error(errorMessage(err, '無法讀取事件'))
    show.value = false
  } finally {
    loading.value = false
  }
})

const timeText = computed(() => {
  const e = ev.value
  if (e === null) return ''
  if (e.allDay) return `${formatDate(e.start)}（全天）`
  return e.end ? `${formatDateTime(e.start)} 至 ${formatDateTime(e.end).slice(11)}` : formatDateTime(e.start)
})
const roomName = computed(() => props.rooms.find(r => r.id === ev.value?.resourceId)?.title ?? '')
/** 被指派的心理師本人、事件有個案 → 可填寫晤談紀錄 */
const canWriteTalk = computed(() => ev.value !== null && ev.value.caserecordId !== null && ev.value.caseAssign === auth.user?.account)

function writeTalk () {
  const e = ev.value
  if (e === null || e.caserecordId === null) return
  show.value = false
  void router.push({ path: '/talks/new', query: { caseId: String(e.caserecordId), calendarId: String(e.id) } })
}

function onDelete () {
  const e = ev.value
  if (e === null || deleting.value) return
  dialog.warning({
    title: '刪除事件',
    content: `確定要刪除「${e.title}」嗎？`,
    positiveText: '刪除',
    negativeText: '取消',
    onPositiveClick: async () => {
      if (deleting.value) return
      deleting.value = true
      try {
        await api.del(`/events/${e.id}`)
        message.success('已刪除事件')
        show.value = false
        emit('deleted', e.id)
      } catch (err) {
        message.error(errorMessage(err))
      } finally {
        deleting.value = false
      }
    }
  })
}
</script>

<template>
  <n-modal v-model:show="show">
    <n-card :title="ev?.title ?? '事件資訊'" style="width: min(500px, 94vw)" :bordered="false" role="dialog" aria-modal="true">
      <n-spin :show="loading">
        <div v-if="ev" class="body">
          <p class="time">
            <span class="dot" :style="{ background: ev.color ?? 'var(--c-sage)' }" />
            {{ timeText }}
          </p>
          <n-descriptions :column="1" label-placement="left" size="small" label-class="lbl">
            <n-descriptions-item v-if="ev.content" label="備註">
              <span class="prewrap">{{ ev.content }}</span>
            </n-descriptions-item>
            <template v-if="caseInfo">
              <n-descriptions-item label="個案學號">{{ caseInfo.memberUid }}</n-descriptions-item>
              <n-descriptions-item label="個案姓名">{{ caseInfo.memberName }}</n-descriptions-item>
              <n-descriptions-item v-if="caseInfo.memberDeptFull" label="系級年班">{{ caseInfo.memberDeptFull }}</n-descriptions-item>
            </template>
            <n-descriptions-item v-if="assigneeName" label="負責心理師">{{ assigneeName }}</n-descriptions-item>
            <n-descriptions-item v-if="roomName" label="使用空間">{{ roomName }}</n-descriptions-item>
          </n-descriptions>
        </div>
        <div v-else class="placeholder" />
      </n-spin>
      <template #footer>
        <n-space justify="end">
          <n-button v-if="ev?.editable" attr-type="button" type="error" ghost :loading="deleting" :disabled="deleting || loading" @click="onDelete">刪除此事件</n-button>
          <n-button v-if="canWriteTalk" attr-type="button" type="primary" :disabled="loading" @click="writeTalk">填寫晤談紀錄</n-button>
          <n-button attr-type="button" @click="show = false">關閉</n-button>
        </n-space>
      </template>
    </n-card>
  </n-modal>
</template>

<style scoped>
.time { display: flex; align-items: center; gap: 10px; margin: 0 0 14px; padding: 10px 14px; border-radius: 10px; background: var(--c-sage-soft); font-size: 14px; }
.dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
.placeholder { min-height: 120px; }
:deep(.lbl) { color: var(--c-ink-muted); white-space: nowrap; }
</style>
