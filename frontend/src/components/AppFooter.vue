<script setup>
// @ts-check
import { formatDateTime } from '../utils/format.js'

/** 建置資訊由 vite.config.js 在建置時寫入 */
const version = String(import.meta.env.VITE_APP_VERSION ?? '')
const commit = String(import.meta.env.VITE_BUILD_COMMIT ?? '')
const builtAt = formatDateTime(String(import.meta.env.VITE_BUILD_TIME ?? ''))
const year = new Date().getFullYear()
</script>

<template>
  <footer class="app-footer">
    <span>© {{ year }} 諮商系統</span>
    <span class="sep" aria-hidden="true">·</span>
    <span>版本 {{ version }}<template v-if="commit">（{{ commit }}）</template></span>
    <template v-if="builtAt">
      <span class="sep" aria-hidden="true">·</span>
      <span>建置 {{ builtAt }}</span>
    </template>
  </footer>
</template>

<style scoped>
.app-footer {
  display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 8px;
  padding: 20px 16px 24px;
  font-size: 12px; color: var(--c-ink-muted); letter-spacing: 0.02em;
}
.sep { opacity: 0.6; }
@media print { .app-footer { display: none; } }
</style>
