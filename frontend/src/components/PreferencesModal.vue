<script setup>
// @ts-check
import { ref, watch } from 'vue'
import { NModal, NCard, NForm, NFormItem, NColorPicker, NButton, NSpace, useMessage } from 'naive-ui'
import { api, errorMessage } from '../api/client.js'

const show = defineModel('show', { type: Boolean, default: false })
const message = useMessage()

const color = ref('#5B8C7A')
const textColor = ref('#FFFFFF')
const loading = ref(false)
const saving = ref(false)

const swatches = ['#5B8C7A', '#6E9C8B', '#5A7FA6', '#8A7BB0', '#C98B3C', '#C2554B', '#B07A8F', '#4F6D7A', '#2F3A36']

watch(show, async (v) => {
  if (!v) return
  loading.value = true
  try {
    const { data } = await api.get('/me/preferences')
    const d = /** @type {{ color: string | null, textColor: string | null }} */ (data)
    color.value = d.color ?? '#5B8C7A'
    textColor.value = d.textColor ?? '#FFFFFF'
  } catch (err) {
    message.error(errorMessage(err, '無法讀取個人化設定'))
  } finally {
    loading.value = false
  }
})

async function onSubmit () {
  if (saving.value) return
  saving.value = true
  try {
    await api.patch('/me/preferences', { color: color.value.toUpperCase().slice(0, 7), textColor: textColor.value.toUpperCase().slice(0, 7) })
    message.success('已更新個人化設定')
    show.value = false
  } catch (err) {
    message.error(errorMessage(err))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <n-modal v-model:show="show" :mask-closable="!saving">
    <n-card title="個人化設定" style="width: min(440px, 92vw)" :bordered="false" role="dialog" aria-modal="true">
      <form @submit.prevent="onSubmit">
        <p class="muted desc">行事曆上你負責的事件會以這個顏色顯示。</p>
        <n-form label-placement="top" :disabled="loading">
          <n-form-item label="標籤顏色">
            <n-color-picker v-model:value="color" :modes="['hex']" :show-alpha="false" :swatches="swatches" />
          </n-form-item>
          <n-form-item label="文字顏色">
            <n-color-picker v-model:value="textColor" :modes="['hex']" :show-alpha="false" :swatches="['#FFFFFF', '#2F3A36']" />
          </n-form-item>
        </n-form>
        <div class="preview" :style="{ background: color, color: textColor }">10:00 晤談・預覽</div>
        <n-space justify="end">
          <n-button attr-type="button" :disabled="saving" @click="show = false">取消</n-button>
          <n-button attr-type="submit" type="primary" :loading="saving" :disabled="saving || loading">儲存</n-button>
        </n-space>
      </form>
    </n-card>
  </n-modal>
</template>

<style scoped>
.desc { margin: 0 0 12px; font-size: 14px; }
.preview { border-radius: 8px; padding: 8px 12px; font-size: 14px; margin: 4px 0 20px; }
</style>
