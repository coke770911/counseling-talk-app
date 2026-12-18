<script setup>
// @ts-check
import { ref, h, onMounted } from 'vue'
import {
  NCard, NButton, NDataTable, NModal, NForm, NFormItem, NInput, NColorPicker, NSwitch, NSpace, NTag, NIcon, NAlert,
  useMessage, useDialog
} from 'naive-ui'
import { Plus, Pencil, Trash } from '@vicons/tabler'
import { api, errorMessage } from '../../api/client.js'
import { formatDateTime } from '../../utils/format.js'
import ColorSwatch from './ColorSwatch.vue'

/**
 * @typedef {object} Room
 * @property {number} id
 * @property {string} title
 * @property {string | null} eventColor
 * @property {boolean} isDisabled
 * @property {string} updatedAt
 */

const message = useMessage()
const dialog = useDialog()

/** @type {import('vue').Ref<Room[]>} */
const rooms = ref([])
const loading = ref(false)

async function load () {
  loading.value = true
  try {
    const { data } = await api.get('/rooms', { params: { includeDisabled: 'true' } })
    rooms.value = /** @type {Room[]} */ (data)
  } catch (err) {
    message.error(errorMessage(err, '無法讀取空間清單'))
  } finally {
    loading.value = false
  }
}
onMounted(load)

// ---- 新增／修改 ----
const showForm = ref(false)
/** @type {import('vue').Ref<number | null>} 修改中的 id；null 表示新增 */
const editingId = ref(null)
const form = ref({ title: '', eventColor: '#5B8C7A', isDisabled: false })
const saving = ref(false)
const formError = ref('')
const swatches = ['#5B8C7A', '#5A7FA6', '#8A7BB0', '#C98B3C', '#C2554B', '#B07A8F', '#4F6D7A', '#3399FF', '#FF9933']

function openCreate () {
  editingId.value = null
  form.value = { title: '', eventColor: '#5B8C7A', isDisabled: false }
  formError.value = ''
  showForm.value = true
}

/** @param {Room} room */
function openEdit (room) {
  editingId.value = room.id
  form.value = { title: room.title, eventColor: room.eventColor ?? '#5B8C7A', isDisabled: room.isDisabled }
  formError.value = ''
  showForm.value = true
}

async function onSubmit () {
  if (saving.value) return
  formError.value = ''
  if (form.value.title.trim() === '') { formError.value = '請輸入空間名稱'; return }
  saving.value = true
  const body = { title: form.value.title.trim(), eventColor: form.value.eventColor.toUpperCase().slice(0, 7), isDisabled: form.value.isDisabled }
  try {
    if (editingId.value === null) {
      await api.post('/rooms', body)
      message.success('已新增空間')
    } else {
      await api.patch(`/rooms/${editingId.value}`, body)
      message.success('已更新空間')
    }
    showForm.value = false
    await load()
  } catch (err) {
    formError.value = errorMessage(err)
  } finally {
    saving.value = false
  }
}

// ---- 刪除 ----
/** @param {Room} room */
function confirmDelete (room) {
  dialog.warning({
    title: '刪除空間',
    content: `確定要刪除「${room.title}」嗎？已排定在這個空間的行事曆事件不會被刪除。若只是暫停使用，建議改用「停用」。`,
    positiveText: '刪除',
    negativeText: '取消',
    onPositiveClick: async () => {
      try {
        await api.del(`/rooms/${room.id}`)
        message.success('已刪除')
        await load()
      } catch (err) {
        message.error(errorMessage(err))
        return false
      }
    }
  })
}

/** @type {import('naive-ui').DataTableColumns<Room>} */
const columns = [
  { title: '#', key: 'no', width: 56, align: 'center', render: (_r, i) => h('span', { class: 'muted' }, String(i + 1)) },
  { title: '空間名稱', key: 'title', sorter: 'default' },
  { title: '標籤顏色', key: 'eventColor', width: 120, render: (r) => h(ColorSwatch, { color: r.eventColor ?? '', label: r.eventColor ?? '' }) },
  {
    title: '狀態', key: 'isDisabled', width: 90,
    render: (r) => h(NTag, { size: 'small', type: r.isDisabled ? 'default' : 'success', bordered: false }, { default: () => (r.isDisabled ? '停用' : '啟用') })
  },
  { title: '最後變更', key: 'updatedAt', width: 170, render: (r) => formatDateTime(r.updatedAt) },
  {
    title: '操作', key: 'actions', width: 150, align: 'right',
    render: (r) => h(NSpace, { justify: 'end', size: 4 }, {
      default: () => [
        h(NButton, { size: 'small', quaternary: true, attrType: 'button', onClick: () => openEdit(r) }, { default: () => '修改', icon: () => h(NIcon, null, { default: () => h(Pencil) }) }),
        h(NButton, { size: 'small', quaternary: true, type: 'error', attrType: 'button', onClick: () => confirmDelete(r) }, { default: () => '刪除', icon: () => h(NIcon, null, { default: () => h(Trash) }) })
      ]
    })
  }
]
</script>

<template>
  <div class="page" style="max-width: 1080px">
    <div class="page-head">
      <div>
        <h1>空間設定</h1>
        <div class="sub">諮商室等可排程的空間；停用後不會出現在行事曆的空間清單</div>
      </div>
      <n-button type="primary" attr-type="button" @click="openCreate">
        <template #icon><n-icon><plus /></n-icon></template>
        新增空間
      </n-button>
    </div>

    <n-card class="card-soft" :bordered="false" :content-style="{ padding: '8px 8px 16px' }">
      <n-data-table :columns="columns" :data="rooms" :loading="loading" :bordered="false" :row-key="(r) => r.id" />
    </n-card>

    <n-modal v-model:show="showForm" :mask-closable="!saving">
      <n-card :title="editingId === null ? '新增空間' : '修改空間'" style="width: min(440px, 92vw)" :bordered="false" role="dialog" aria-modal="true">
        <form @submit.prevent="onSubmit">
          <n-form label-placement="top">
            <n-form-item label="空間名稱" required>
              <n-input v-model:value="form.title" :maxlength="20" show-count placeholder="例如：諮商室一" />
            </n-form-item>
            <n-form-item label="標籤顏色">
              <n-color-picker v-model:value="form.eventColor" :modes="['hex']" :show-alpha="false" :swatches="swatches" />
            </n-form-item>
            <n-form-item label="停用">
              <n-switch v-model:value="form.isDisabled" />
            </n-form-item>
          </n-form>
          <n-alert v-if="formError" type="error" :show-icon="false" class="err">{{ formError }}</n-alert>
          <n-space justify="end">
            <n-button attr-type="button" :disabled="saving" @click="showForm = false">取消</n-button>
            <n-button attr-type="submit" type="primary" :loading="saving" :disabled="saving">儲存</n-button>
          </n-space>
        </form>
      </n-card>
    </n-modal>
  </div>
</template>

<style scoped>
.err { margin-bottom: 16px; }
</style>
