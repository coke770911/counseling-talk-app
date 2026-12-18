<script setup>
import { NResult, NButton } from 'naive-ui'
</script>

<template>
  <div class="wrap">
    <n-result status="404" title="找不到這個頁面" description="網址可能打錯了，或頁面已經移動。">
      <template #footer>
        <router-link to="/calendar"><n-button type="primary">回到行事曆</n-button></router-link>
      </template>
    </n-result>
  </div>
</template>

<style scoped>
.wrap { min-height: 100%; display: flex; align-items: center; justify-content: center; padding: 40px; }
</style>
