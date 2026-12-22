<script setup>
// @ts-check

/** 建置資訊由 vite.config.js 在建置時寫入 */
const version = String(import.meta.env.VITE_APP_VERSION ?? '')
const commit = String(import.meta.env.VITE_BUILD_COMMIT ?? '')
/** 版權年份取建置日期的年份（建置資訊缺少時才用今年），不需手動更新 */
const builtAt = new Date(String(import.meta.env.VITE_BUILD_TIME ?? ''))
/** @type {number} */
const year = Number.isNaN(builtAt.getTime()) ? new Date().getFullYear() : builtAt.getFullYear()
</script>

<template>
  <footer class="app-footer">
    <span>© {{ year }} 亞東科技大學 諮商中心</span>
    <span class="sep" aria-hidden="true">·</span>
    <span>版本 {{ version }}<template v-if="commit">（{{ commit }}）</template></span>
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
