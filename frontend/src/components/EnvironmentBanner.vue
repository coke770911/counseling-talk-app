<script setup>
// @ts-check
import { environmentInfo } from '../environment.js'
</script>

<template>
  <div v-if="environmentInfo" class="env-banner" role="status">
    <strong>{{ environmentInfo.label }}</strong>
    <span>{{ environmentInfo.text }}</span>
  </div>
</template>

<style scoped>
/* 固定在最上層：開啟對話框時也看得到；不攔截滑鼠 */
.env-banner {
  position: fixed; inset: 0 0 auto; z-index: 100000; pointer-events: none;
  height: var(--env-banner-h);
  display: flex; align-items: center; justify-content: center; gap: 12px;
  padding: 0 12px; overflow: hidden; white-space: nowrap;
  font-size: 14px; color: #3A2400;
  background: repeating-linear-gradient(-45deg, #FFC53D 0 18px, #FFB01F 18px 36px);
  border-bottom: 2px solid #B86E00;
}
.env-banner strong { flex: none; font-size: 15px; letter-spacing: 0.12em; }
.env-banner span { overflow: hidden; text-overflow: ellipsis; }
@media (max-width: 480px) { .env-banner { font-size: 12px; gap: 8px; } .env-banner strong { font-size: 13px; letter-spacing: 0.04em; } }
@media print { .env-banner { display: none; } }
</style>
