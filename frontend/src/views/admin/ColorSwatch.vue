<script setup>
// @ts-check
/** 表格中的顏色標籤預覽（底色＋文字色） */
defineProps({
  color: { type: String, default: '' },
  textColor: { type: String, default: '#FFFFFF' },
  label: { type: String, default: '預覽' }
})
</script>

<template>
  <span class="swatch" :style="{ background: color || '#E5E1D8', color: textColor || '#2F3A36' }">{{ label }}</span>
</template>

<style scoped>
.swatch {
  display: inline-block;
  min-width: 56px;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 12px;
  text-align: center;
  border: 1px solid rgba(47, 58, 54, 0.08);
}
</style>
