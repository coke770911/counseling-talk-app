<script setup>
// @ts-check
/**
 * 行事曆：空間（resource）時間格、週、月、清單；選取時段新增、點事件看資訊、拖拉移動
 */
import { ref, shallowRef, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NCard, NButton, NIcon, useMessage } from 'naive-ui'
import { FileExport } from '@vicons/tabler'
import FullCalendar from '@fullcalendar/vue3'
import resourceTimeGridPlugin from '@fullcalendar/resource-timegrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import dayGridPlugin from '@fullcalendar/daygrid'
import listPlugin from '@fullcalendar/list'
import interactionPlugin from '@fullcalendar/interaction'
import zhTwLocale from '@fullcalendar/core/locales/zh-tw'
import { api, errorMessage } from '../../api/client.js'
import { palette } from '../../theme.js'
import { can } from '../../auth.js'
import { lookups } from '../../composables/lookups.js'
import { exportXlsx } from '../../utils/excel.js'
import EventCreateModal from './EventCreateModal.vue'
import EventInfoModal from './EventInfoModal.vue'
import IntakePanel from './IntakePanel.vue'
import IntakeScheduleModal from './IntakeScheduleModal.vue'

/** @typedef {import('@fullcalendar/core').CalendarOptions} CalendarOptions */

/**
 * @typedef {object} EventDto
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
 * @property {string | null} creator
 * @property {boolean} editable
 */

const route = useRoute()
const router = useRouter()
const message = useMessage()

/** @type {import('vue').Ref<InstanceType<typeof FullCalendar> | null>} */
const calendarRef = ref(null)
/** @type {import('vue').Ref<{ id: number, title: string }[]>} */
const rooms = ref([])

const showCreate = ref(false)
/** @type {import('vue').Ref<{ start: Date, end: Date, allDay: boolean, roomId: number | null } | null>} */
const selection = ref(null)
const showInfo = ref(false)
/** @type {import('vue').Ref<number | null>} */
const infoEventId = ref(null)

/**
 * 網址 ?date=YYYY-MM-DD（通知連結）→ 要顯示的日期
 * @returns {string | undefined}
 */
function queryDate () {
  const d = route.query.date
  return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined
}

// ---- 學生預約：清單點選或通知連結（?intake=編號）→ 開啟安排視窗 ----
const canIntake = can('intake.manage')
/** @type {import('vue').Ref<InstanceType<typeof IntakePanel> | null>} */
const intakePanel = ref(null)
const showIntake = ref(false)
/** @type {import('vue').Ref<number | null>} */
const intakeId = ref(null)

/** @param {number} id */
function openIntake (id) {
  intakeId.value = id
  showIntake.value = true
}

watch(() => route.query.intake, (v) => {
  if (!canIntake || typeof v !== 'string' || !/^\d+$/.test(v)) return
  openIntake(Number(v))
  // 開啟後移除參數，再點同一則通知時才會再次開啟
  const query = { ...route.query }
  delete query.intake
  void router.replace({ query })
}, { immediate: true })

/** @param {string | null} start 排定的開始時間；取消或已被處理時為 null */
function onIntakeHandled (start) {
  void intakePanel.value?.reload()
  if (start === null) return
  calendarApi()?.gotoDate(start)
  refetch()
}

function calendarApi () {
  return calendarRef.value?.getApi() ?? null
}

// ---- 匯出 Excel：目前畫面顯示的日期區間 ----
const exporting = ref(false)
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

/**
 * @param {number} n
 * @returns {string}
 */
const pad2 = (n) => String(n).padStart(2, '0')
/**
 * @param {Date} d
 * @returns {string} YYYY-MM-DD（瀏覽器時區）
 */
const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
/**
 * @param {Date} d
 * @returns {string} HH:mm
 */
const hm = (d) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`

async function onExport () {
  if (exporting.value) return
  const cal = calendarApi()
  if (cal === null) return
  exporting.value = true
  try {
    const { activeStart, activeEnd } = cal.view
    const [res, staff] = await Promise.all([
      api.get('/events', { params: { start: activeStart.toISOString(), end: activeEnd.toISOString() } }),
      lookups.staff()
    ])
    const names = new Map(staff.map(s => [s.account, s.username]))
    const roomNames = new Map(rooms.value.map(r => [r.id, r.title]))
    const list = /** @type {EventDto[]} */ (res.data)
      .slice()
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
    if (list.length === 0) { message.info('這個區間沒有事件'); return }
    const rows = list.map(e => {
      const start = new Date(e.start)
      const end = e.end === null ? null : new Date(e.end)
      return {
        date: ymd(start),
        weekday: WEEKDAYS[start.getDay()],
        start: e.allDay ? '全天' : hm(start),
        end: e.allDay || end === null ? '' : hm(end),
        room: e.resourceId === null ? '' : (roomNames.get(e.resourceId) ?? ''),
        title: e.title,
        counselor: e.caseAssign === null ? '' : (names.get(e.caseAssign) ?? e.caseAssign),
        caseId: e.caserecordId,
        content: e.content ?? '',
        creator: e.creator === null ? '' : (names.get(e.creator) ?? e.creator)
      }
    })
    // activeEnd 是「不含」的結束日，檔名顯示最後一天
    const last = new Date(activeEnd.getTime() - 1)
    await exportXlsx(rows, [
      { title: '日期', key: 'date', width: 12 },
      { title: '星期', key: 'weekday', width: 6 },
      { title: '開始', key: 'start', width: 8 },
      { title: '結束', key: 'end', width: 8 },
      { title: '空間', key: 'room', width: 12 },
      { title: '標題', key: 'title', width: 28 },
      { title: '心理師', key: 'counselor', width: 12 },
      { title: '個案編號', key: 'caseId', width: 10 },
      { title: '備註', key: 'content', width: 36 },
      { title: '建立者', key: 'creator', width: 12 }
    ], `行事曆_${ymd(activeStart)}_${ymd(last)}.xlsx`, { resource: 'calendar' })
  } catch (err) {
    message.error(errorMessage(err, '匯出失敗，請稍後再試。'))
  } finally {
    exporting.value = false
  }
}

/** 重新載入事件 */
function refetch () {
  calendarApi()?.refetchEvents()
}

/** @type {import('vue').ShallowRef<CalendarOptions>} */
const options = shallowRef({
  plugins: [resourceTimeGridPlugin, timeGridPlugin, dayGridPlugin, listPlugin, interactionPlugin],
  // 空間排程（resource-timegrid）是 FullCalendar 付費外掛；校內非商業使用採非商業授權（公開授權字串，不是機密）
  schedulerLicenseKey: 'CC-Attribution-NonCommercial-NoDerivatives',
  locale: zhTwLocale,
  initialView: 'resourceTimeGridFourDay',
  initialDate: queryDate(),
  headerToolbar: {
    left: 'today prev,next',
    center: 'title',
    right: 'resourceTimeGridFourDay,resourceTimeGridDay,timeGridWeek,dayGridMonth,listWeek'
  },
  views: {
    resourceTimeGridFourDay: { type: 'resourceTimeGrid', duration: { days: 7 }, buttonText: '空間近五天' },
    resourceTimeGridDay: { buttonText: '空間單日' }
  },
  hiddenDays: [0, 6],
  height: 'auto',
  slotMinTime: '08:00:00',
  slotMaxTime: '22:00:00',
  slotDuration: '00:10:00',
  slotLabelInterval: '01:00',
  firstDay: 1,
  navLinks: true,
  nowIndicator: true,
  selectable: true,
  selectMirror: true,
  editable: true,
  eventResizableFromStart: false,
  datesAboveResources: true,
  resourceAreaHeaderContent: '空間名稱',
  eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
  slotLabelFormat: { hour: '2-digit', minute: '2-digit', hour12: false },

  resources: (_info, success, failure) => {
    api.get('/rooms')
      .then(r => {
        const list = /** @type {{ id: number, title: string }[]} */ (r.data)
        rooms.value = list.map(x => ({ id: x.id, title: x.title }))
        success(list.map(x => ({ id: String(x.id), title: x.title })))
      })
      .catch((/** @type {unknown} */ err) => {
        message.error(errorMessage(err, '無法載入空間'))
        failure(err instanceof Error ? err : new Error('無法載入空間'))
      })
  },

  events: (info, success, failure) => {
    api.get('/events', { params: { start: info.start.toISOString(), end: info.end.toISOString() } })
      .then(r => {
        const list = /** @type {EventDto[]} */ (r.data)
        success(list.map(e => ({
          id: String(e.id),
          title: e.title,
          start: e.start,
          end: e.end ?? undefined,
          allDay: e.allDay,
          resourceId: e.resourceId === null ? undefined : String(e.resourceId),
          backgroundColor: e.color ?? palette.sage,
          borderColor: e.color ?? palette.sage,
          textColor: e.textColor ?? '#FFFFFF',
          editable: e.editable,
          extendedProps: { content: e.content ?? '' }
        })))
      })
      .catch((/** @type {unknown} */ err) => {
        message.error(errorMessage(err, '無法載入行事曆'))
        failure(err instanceof Error ? err : new Error('無法載入行事曆'))
      })
  },

  // 滑過顯示備註
  eventDidMount: (arg) => {
    const content = /** @type {string} */ (arg.event.extendedProps.content ?? '')
    arg.el.setAttribute('title', content || arg.event.title)
  },

  // 選取時段 → 新增
  select: (arg) => {
    selection.value = {
      start: arg.start,
      end: arg.end,
      allDay: arg.allDay,
      roomId: arg.resource ? Number(arg.resource.id) : null
    }
    showCreate.value = true
    calendarApi()?.unselect()
  },

  // 點事件 → 資訊
  eventClick: (arg) => {
    arg.jsEvent.preventDefault()
    infoEventId.value = Number(arg.event.id)
    showInfo.value = true
  },

  // 拖拉／調整長度 → 更新；失敗還原
  eventChange: (arg) => {
    const resources = arg.event.getResources()
    api.patch(`/events/${arg.event.id}`, {
      start: arg.event.start ? arg.event.start.toISOString() : null,
      end: arg.event.end ? arg.event.end.toISOString() : null,
      allDay: arg.event.allDay,
      resourceId: resources.length > 0 ? Number(resources[0].id) : null
    }).then(() => {
      message.success('已更新時間')
    }).catch((/** @type {unknown} */ err) => {
      arg.revert()
      message.error(errorMessage(err))
    })
  }
})

// 已在本頁時點了另一則通知（?date= 改變）→ 跳到該日
watch(() => route.query.date, () => {
  const d = queryDate()
  if (d) calendarApi()?.gotoDate(d)
})

onMounted(() => {
  const d = queryDate()
  if (d) calendarApi()?.gotoDate(d)
})

/** @param {number} _id */
function onDeleted (_id) {
  refetch()
}
</script>

<template>
  <div class="page calendar-page">
    <div class="page-head">
      <div>
        <h1>行事曆</h1>
        <div class="sub">拖曳空白時段即可新增事件；可拖拉事件調整時間或空間</div>
      </div>
      <n-button attr-type="button" secondary :loading="exporting" :disabled="exporting" @click="onExport">
        <template #icon><n-icon><file-export /></n-icon></template>
        匯出 Excel
      </n-button>
    </div>
    <intake-panel v-if="canIntake" ref="intakePanel" @select="openIntake" />
    <n-card class="card-soft cal-card" :content-style="{ padding: '16px 18px 20px' }">
      <full-calendar ref="calendarRef" :options="options" />
    </n-card>

    <event-create-modal v-model:show="showCreate" :selection="selection" :rooms="rooms" @created="refetch" />
    <event-info-modal v-model:show="showInfo" :event-id="infoEventId" :rooms="rooms" @deleted="onDeleted" />
    <intake-schedule-modal v-if="canIntake" v-model:show="showIntake" :request-id="intakeId" :rooms="rooms" @handled="onIntakeHandled" />
  </div>
</template>

<style scoped>
.calendar-page { max-width: 1600px; }

/* FullCalendar 套用「溫和專業」配色 */
.cal-card :deep(.fc) {
  --fc-border-color: #EEEBE4;
  --fc-page-bg-color: #FFFFFF;
  --fc-neutral-bg-color: #FBFAF7;
  --fc-neutral-text-color: var(--c-ink-muted);
  --fc-today-bg-color: rgba(230, 239, 234, 0.55);
  --fc-now-indicator-color: #C2554B;
  --fc-highlight-color: rgba(91, 140, 122, 0.16);
  --fc-event-bg-color: #5B8C7A;
  --fc-event-border-color: #5B8C7A;
  --fc-list-event-hover-bg-color: #F6F9F7;
  --fc-button-bg-color: #FFFFFF;
  --fc-button-border-color: #E5E1D8;
  --fc-button-text-color: #2F3A36;
  --fc-button-hover-bg-color: #F6F9F7;
  --fc-button-hover-border-color: #D8D3C8;
  --fc-button-active-bg-color: #E6EFEA;
  --fc-button-active-border-color: #5B8C7A;
  font-size: 14px;
  color: var(--c-ink);
}
.cal-card :deep(.fc .fc-toolbar.fc-header-toolbar) { margin-bottom: 16px; gap: 8px; flex-wrap: wrap; }
.cal-card :deep(.fc .fc-toolbar-title) { font-size: 19px; font-weight: 600; letter-spacing: 0.02em; }
.cal-card :deep(.fc .fc-button) {
  border-radius: 10px;
  font-weight: 500;
  padding: 6px 12px;
  box-shadow: none !important;
  transition: background-color 0.15s, border-color 0.15s;
}
.cal-card :deep(.fc .fc-button-group > .fc-button) { border-radius: 0; }
.cal-card :deep(.fc .fc-button-group > .fc-button:first-child) { border-top-left-radius: 10px; border-bottom-left-radius: 10px; }
.cal-card :deep(.fc .fc-button-group > .fc-button:last-child) { border-top-right-radius: 10px; border-bottom-right-radius: 10px; }
.cal-card :deep(.fc .fc-button-primary:not(:disabled).fc-button-active) { color: #4A7465; font-weight: 600; }
.cal-card :deep(.fc .fc-button:focus-visible) { outline: 2px solid #5B8C7A; outline-offset: 1px; }
.cal-card :deep(.fc .fc-col-header-cell-cushion),
.cal-card :deep(.fc .fc-daygrid-day-number) { color: var(--c-ink-soft); text-decoration: none; font-weight: 500; }
.cal-card :deep(.fc .fc-timegrid-slot-label-cushion) { color: var(--c-ink-muted); font-size: 12px; }
.cal-card :deep(.fc .fc-timegrid-slot) { height: 1.1em; }
.cal-card :deep(.fc-theme-standard .fc-scrollgrid) { border-radius: 12px; overflow: hidden; }
.cal-card :deep(.fc .fc-event) { border-radius: 6px; padding: 1px 3px; cursor: pointer; }
.cal-card :deep(.fc .fc-timegrid-event .fc-event-main) { padding: 2px 4px; }
.cal-card :deep(.fc .fc-list-day-cushion) { background: #FBFAF7; }

@media (max-width: 768px) {
  .cal-card :deep(.fc .fc-toolbar.fc-header-toolbar) { flex-direction: column; align-items: stretch; }
  .cal-card :deep(.fc .fc-toolbar-chunk) { display: flex; justify-content: center; flex-wrap: wrap; }
}
</style>
