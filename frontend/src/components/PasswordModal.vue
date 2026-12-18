<script setup>
// @ts-check
import { ref, watch } from 'vue'
import { NModal, NCard, NForm, NFormItem, NInput, NButton, NSpace, NAlert, useMessage } from 'naive-ui'
import { api, errorMessage } from '../api/client.js'

const show = defineModel('show', { type: Boolean, default: false })
const message = useMessage()

const password = ref('')
const confirmPassword = ref('')
const saving = ref(false)
const error = ref('')

watch(show, (v) => {
  if (v) { password.value = ''; confirmPassword.value = ''; error.value = '' }
})

async function onSubmit () {
  if (saving.value) return
  error.value = ''
  if (password.value.length < 8) { error.value = '密碼至少 8 個字元'; return }
  if (password.value !== confirmPassword.value) { error.value = '兩次輸入的密碼不一致'; return }
  saving.value = true
  try {
    await api.put('/me/password', { password: password.value, confirmPassword: confirmPassword.value })
    message.success('密碼已修改，其他裝置的登入已全部登出')
    show.value = false
  } catch (err) {
    error.value = errorMessage(err)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <n-modal v-model:show="show" :mask-closable="!saving">
    <n-card title="修改密碼" style="width: min(420px, 92vw)" :bordered="false" role="dialog" aria-modal="true">
      <form @submit.prevent="onSubmit">
        <p class="muted desc">這是本系統的本機密碼；使用學校帳號登入的人不受影響。修改後，其他裝置會被登出。</p>
        <n-form label-placement="top">
          <n-form-item label="新密碼">
            <n-input v-model:value="password" type="password" show-password-on="click" placeholder="至少 8 個字元" :input-props="{ autocomplete: 'new-password' }" />
          </n-form-item>
          <n-form-item label="確認新密碼">
            <n-input v-model:value="confirmPassword" type="password" show-password-on="click" :input-props="{ autocomplete: 'new-password' }" />
          </n-form-item>
        </n-form>
        <n-alert v-if="error" type="error" :show-icon="false" class="err">{{ error }}</n-alert>
        <n-space justify="end">
          <n-button attr-type="button" :disabled="saving" @click="show = false">取消</n-button>
          <n-button attr-type="submit" type="primary" :loading="saving" :disabled="saving">修改</n-button>
        </n-space>
      </form>
    </n-card>
  </n-modal>
</template>

<style scoped>
.desc { margin: 0 0 12px; font-size: 14px; line-height: 1.7; }
.err { margin-bottom: 16px; }
</style>
