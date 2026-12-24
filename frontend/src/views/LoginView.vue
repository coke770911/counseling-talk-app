<script setup>
// @ts-check
import { ref, nextTick, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NInput, NButton, NAlert, NIcon } from 'naive-ui'
import { Refresh } from '@vicons/tabler'
import { login } from '../auth.js'
import { api, ApiError } from '../api/client.js'
import AppFooter from '../components/AppFooter.vue'

const route = useRoute()
const router = useRouter()

const account = ref('')
const password = ref('')
const captchaCode = ref('')
const captchaId = ref('')
const captchaImage = ref('')
const captchaLoading = ref(false)
const loading = ref(false)
const message = ref('')

/** @typedef {InstanceType<typeof NInput>} InputRef */
/** @type {import('vue').Ref<InputRef | null>} */
const accountInput = ref(null)
/** @type {import('vue').Ref<InputRef | null>} */
const passwordInput = ref(null)
/** @type {import('vue').Ref<InputRef | null>} */
const captchaInput = ref(null)

/** 換一張驗證碼（每次送出後不論成敗都要換） */
async function refreshCaptcha () {
  if (captchaLoading.value) return
  captchaLoading.value = true
  captchaCode.value = ''
  try {
    const { data } = await api.get('/auth/captcha', { skipAuthRedirect: true })
    const d = /** @type {{ id: string, image: string }} */ (data)
    captchaId.value = d.id
    captchaImage.value = d.image
  } catch (err) {
    captchaId.value = ''
    captchaImage.value = ''
    message.value = err instanceof ApiError && err.status === 429
      ? (err.detail ?? '嘗試次數過多，請稍後再試。')
      : '無法取得驗證碼，請稍後再試。'
  } finally {
    captchaLoading.value = false
  }
}

onMounted(() => {
  void refreshCaptcha()
  accountInput.value?.focus()
})

/** @param {string} v 只保留數字、最多 4 碼 */
function onCaptchaInput (v) {
  captchaCode.value = v.replace(/\D/g, '').slice(0, 4)
}

/** Enter 送出只由 form submit 處理，不另外綁 keyup.enter */
async function onSubmit () {
  if (loading.value) return
  message.value = ''
  if (account.value.trim() === '' || password.value === '') {
    message.value = '請輸入帳號與密碼。'
    ;(account.value.trim() === '' ? accountInput : passwordInput).value?.focus()
    return
  }
  if (captchaCode.value.length !== 4) {
    message.value = '請輸入 4 碼驗證碼。'
    captchaInput.value?.focus()
    return
  }
  loading.value = true
  /** @type {'captcha' | 'password' | null} */
  let focus = null
  try {
    await login(account.value.trim(), password.value, captchaId.value, captchaCode.value)
    const redirect = typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/') && !route.query.redirect.startsWith('//')
      ? route.query.redirect
      : '/calendar'
    await router.replace(redirect)
    return
  } catch (err) {
    if (err instanceof ApiError && err.status === 400) {
      message.value = err.detail ?? '驗證碼錯誤或已過期，請重新輸入。'
      focus = 'captcha'
    } else if (err instanceof ApiError && err.status === 401) {
      message.value = err.detail ?? '帳號或密碼錯誤，或尚未開通帳號。'
      focus = 'password'
    } else if (err instanceof ApiError && err.status === 429) {
      message.value = err.detail ?? '嘗試次數過多，請稍後再試。'
    } else {
      message.value = '服務暫時無法使用，請稍後再試。'
    }
  } finally {
    loading.value = false
  }
  // 失敗：不清除密碼，只換新驗證碼
  await refreshCaptcha()
  await nextTick()
  if (focus === 'captcha') captchaInput.value?.focus()
  else if (focus === 'password') {
    passwordInput.value?.focus()
    passwordInput.value?.select()
  }
}
</script>

<template>
  <div class="login">
    <section class="brand">
      <div class="brand-inner">
        <div class="logo" aria-hidden="true">
          <svg viewBox="0 0 32 32" width="44" height="44"><rect width="32" height="32" rx="9" fill="#F7F5F0" /><path d="M9 14.5c0-3.6 3.1-6.5 7-6.5s7 2.9 7 6.5-3.1 6.5-7 6.5c-.9 0-1.8-.2-2.6-.5L9.5 23l1-3.6C9.6 18.1 9 16.4 9 14.5z" fill="#5B8C7A" /></svg>
        </div>
        <h1>諮商系統</h1>
        <p>晤談排程、個案追蹤與紀錄，<br>集中在一個安靜的地方。</p>
      </div>
      <div class="leaf leaf-a" aria-hidden="true" />
      <div class="leaf leaf-b" aria-hidden="true" />
    </section>

    <section class="panel">
      <form class="card" novalidate @submit.prevent="onSubmit">
        <h2>登入</h2>
        <p class="hint">請使用學校帳號密碼登入</p>

        <label class="field">
          <span>帳號</span>
          <n-input
            ref="accountInput"
            v-model:value="account"
            size="large"
            placeholder="帳號"
            :input-props="{ autocomplete: 'username', name: 'account' }"
            :disabled="loading"
          />
        </label>

        <label class="field">
          <span>密碼</span>
          <n-input
            ref="passwordInput"
            v-model:value="password"
            type="password"
            size="large"
            show-password-on="click"
            placeholder="密碼"
            :input-props="{ autocomplete: 'current-password', name: 'password' }"
            :disabled="loading"
          />
        </label>

        <div class="field">
          <label for="captcha-code">驗證碼</label>
          <div class="captcha">
            <n-input
              ref="captchaInput"
              :value="captchaCode"
              size="large"
              placeholder="4 碼數字"
              :maxlength="4"
              :input-props="{ id: 'captcha-code', inputmode: 'numeric', autocomplete: 'off', name: 'captcha' }"
              :disabled="loading"
              @update:value="onCaptchaInput"
            />
            <img v-if="captchaImage" :src="captchaImage" alt="驗證碼圖片" class="captcha-img" width="140" height="48">
            <div v-else class="captcha-img placeholder" />
            <n-button
              attr-type="button"
              quaternary
              circle
              :loading="captchaLoading"
              :disabled="loading || captchaLoading"
              aria-label="換一張驗證碼"
              title="換一張"
              @click="refreshCaptcha"
            >
              <template #icon><n-icon><refresh /></n-icon></template>
            </n-button>
          </div>
        </div>

        <n-alert v-if="message" type="error" :show-icon="false" class="msg" aria-live="assertive">{{ message }}</n-alert>

        <n-button attr-type="submit" type="primary" size="large" block :loading="loading" :disabled="loading || !captchaId">
          登入
        </n-button>
      </form>
      <app-footer class="login-footer" />
    </section>
  </div>
</template>

<style scoped>
.login {
  min-height: calc(100vh - var(--env-banner-h));
  display: grid;
  grid-template-columns: minmax(320px, 5fr) 7fr;
  background: var(--c-cream);
}
.brand {
  position: relative;
  overflow: hidden;
  background: linear-gradient(160deg, #6E9C8B 0%, #5B8C7A 55%, #4A7465 100%);
  color: #F7F5F0;
  display: flex;
  align-items: center;
  padding: 48px;
}
.brand-inner { position: relative; z-index: 1; max-width: 360px; }
.brand h1 { font-size: 32px; font-weight: 600; letter-spacing: 0.08em; margin: 20px 0 12px; }
.brand p { font-size: 16px; line-height: 1.9; opacity: 0.9; margin: 0; }
.leaf { position: absolute; border-radius: 50%; background: rgba(247, 245, 240, 0.08); }
.leaf-a { width: 420px; height: 420px; right: -160px; bottom: -140px; }
.leaf-b { width: 220px; height: 220px; left: -80px; top: -60px; }

.panel { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 32px; }
.card {
  width: 100%;
  max-width: 400px;
  background: var(--c-surface);
  border: 1px solid var(--c-line);
  border-radius: 18px;
  box-shadow: var(--shadow-card);
  padding: 36px 32px 32px;
}
.card h2 { margin: 0; font-size: 22px; font-weight: 600; }
.hint { margin: 6px 0 24px; color: var(--c-ink-muted); font-size: 14px; }
.field { display: block; margin-bottom: 18px; }
.field > span, .field > label { display: block; font-size: 14px; color: var(--c-ink-soft); margin-bottom: 6px; }
.captcha { display: flex; align-items: center; gap: 8px; }
.captcha :deep(.n-input) { flex: 1; min-width: 0; }
.captcha-img { flex: none; border-radius: 8px; border: 1px solid var(--c-line); display: block; user-select: none; }
.captcha-img.placeholder { width: 140px; height: 48px; background: #F3F1EB; }
.msg { margin-bottom: 16px; }
.login-footer { margin-top: 24px; }

@media (max-width: 820px) {
  .login { grid-template-columns: 1fr; }
  .brand { padding: 32px 28px; }
  .brand h1 { font-size: 24px; margin-top: 12px; }
  .brand p { display: none; }
}
@media (max-width: 420px) {
  .card { padding: 28px 20px 24px; }
  .captcha-img { width: 112px; height: 38px; }
}
</style>
