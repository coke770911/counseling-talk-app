<script setup>
import { NConfigProvider, NMessageProvider, NDialogProvider, NNotificationProvider, NLoadingBarProvider, zhTW, dateZhTW } from 'naive-ui'
import { themeOverrides } from './theme.js'
import EnvironmentBanner from './components/EnvironmentBanner.vue'
</script>

<template>
  <n-config-provider :theme-overrides="themeOverrides" :locale="zhTW" :date-locale="dateZhTW">
    <environment-banner />
    <n-loading-bar-provider>
      <n-dialog-provider>
        <n-notification-provider placement="top-right">
          <n-message-provider placement="top">
            <router-view />
          </n-message-provider>
        </n-notification-provider>
      </n-dialog-provider>
    </n-loading-bar-provider>
  </n-config-provider>
</template>
