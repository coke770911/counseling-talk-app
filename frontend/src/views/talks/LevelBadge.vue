<script setup>
// @ts-check
/**
 * 危機評估燈號：淡色底的圓角標籤（顏色取自參考資料的 colorValue）
 */
import { computed } from 'vue'

const props = defineProps({
  label: { type: String, default: '' },
  color: { type: /** @type {import('vue').PropType<string | null>} */ (String), default: null }
})

/** 舊版沒有顏色時預設綠色 */
const base = computed(() => (props.color && /^#[0-9a-fA-F]{6}$/.test(props.color) ? props.color : '#A6FFA6'))
</script>

<template>
  <span v-if="label" class="level-badge">
    <span class="dot" :style="{ backgroundColor: base }" />
    <span class="text" :style="{ backgroundColor: base + '33', borderColor: base }">{{ label }}</span>
  </span>
</template>

<style scoped>
.level-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex: none;
}
.text {
  padding: 1px 10px;
  border-radius: 999px;
  border: 1px solid;
  font-size: 13px;
  line-height: 20px;
  color: var(--text-color, #333);
  white-space: nowrap;
}
</style>
