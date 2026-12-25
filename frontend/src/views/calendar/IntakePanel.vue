<script setup>
// @ts-check
/**
 * 待安排的學生預約清單（行事曆上方）；點選後由行事曆開啟安排視窗
 */
import { ref, onMounted } from 'vue'
import { NCard, NButton, NTag, NSpin } from 'naive-ui'
import { api, errorMessage } from '../../api/client.js'
import { formatDateTime } from '../../utils/format.js'

/** @typedef {import('./types.js').IntakeRequest} IntakeRequest */

const emit = defineEmits(['select'])

/** @type {import('vue').Ref<IntakeRequest[]>} */
const items = ref([])
const loading = ref(false)
const error = ref('')

async function reload () {
  loading.value = true
  error.value = ''
  try {
    const { data } = await api.get('/intake-requests')
    items.value = /** @type {IntakeRequest[]} */ (data)
  } catch (err) {
    error.value = errorMessage(err, '無法載入學生預約')
  } finally {
    loading.value = false
  }
}

onMounted(reload)
defineExpose({ reload })
</script>

<template>
  <n-card class="card-soft panel" :content-style="{ padding: '14px 18px' }">
    <div class="head">
      <h2>學生預約 <span class="muted">待安排 {{ items.length }} 筆</span></h2>
      <n-button attr-type="button" size="small" quaternary :loading="loading" :disabled="loading" @click="reload">重新整理</n-button>
    </div>
    <p v-if="error" class="error">{{ error }}</p>
    <n-spin v-else-if="items.length > 0" :show="loading">
      <ul class="list">
        <li v-for="r in items" :key="r.id">
          <button type="button" class="row" @click="emit('select', r.id)">
            <span class="who"><strong>{{ r.memberName }}</strong> <span class="muted">{{ r.memberUid }} {{ r.unitName ?? '' }}</span></span>
            <span class="tags"><n-tag v-for="s in r.services" :key="s" size="small" :bordered="false">{{ s }}</n-tag></span>
            <span class="time">希望 {{ formatDateTime(r.preferredTimes[0]?.start) }}<span v-if="r.preferredTimes.length > 1" class="muted">（另有 {{ r.preferredTimes.length - 1 }} 個時段）</span></span>
            <span class="muted">{{ formatDateTime(r.createdAt) }} 送出</span>
          </button>
        </li>
      </ul>
    </n-spin>
  </n-card>
</template>

<style scoped>
.panel { margin-bottom: 16px; }
.head { display: flex; align-items: center; justify-content: space-between; }
h2 { margin: 0; font-size: 16px; font-weight: 600; }
h2 .muted { margin-left: 6px; font-size: 13px; font-weight: 400; }
.error { margin: 8px 0 0; color: #C2554B; }
.list { list-style: none; margin: 8px 0 0; padding: 0; max-height: 260px; overflow-y: auto; }
.row {
  display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1.3fr) minmax(0, 1.4fr) auto; gap: 12px; align-items: center;
  width: 100%; padding: 10px; border: 0; border-top: 1px solid #EEEBE4; background: none; font: inherit; font-size: 14px; color: inherit; text-align: left; cursor: pointer;
}
.row:hover { background: #F6F9F7; }
.row:focus-visible { outline: 2px solid #5B8C7A; outline-offset: -2px; }
.tags { display: flex; flex-wrap: wrap; gap: 4px; }
@media (max-width: 768px) { .row { grid-template-columns: 1fr; gap: 4px; } }
</style>
