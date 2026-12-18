<script setup>
// @ts-check
import ReportPage from './ReportPage.vue'
import { distinct } from './stats.js'

const columns = [
  { title: '個案編號', key: 'caseId' },
  { title: '學院', key: 'coll_name' },
  { title: '部別', key: 'dept_type_name' },
  { title: '系所', key: 'dept_name' },
  { title: '年級', key: 'degree' },
  { title: '性別', key: 'sex' },
  { title: '晤談編號', key: 'tk_id' },
  { title: '危機評估', key: 'tk_level' },
  { title: '晤談心理師', key: 'username' },
  { title: '處理方式', key: 'ProcesseText' },
  { title: '主題', key: 'main_content' },
  { title: '主題子項', key: 'sub_content' }
]

/** @param {Record<string, unknown>[]} rows */
const stats = (rows) => [
  { label: '晤談次數', value: distinct(rows, 'tk_id') },
  { label: '個案數', value: distinct(rows, 'caseId') },
  { label: '資料列', value: rows.length }
]
</script>

<template>
  <report-page
    title="晤談紀錄查詢"
    description="依晤談日期查詢晤談紀錄原始資料（每個主題子項一列）"
    endpoint="/reports/talk-records"
    :columns="columns"
    :stats="stats"
    file-name="晤談紀錄資料.xlsx"
  />
</template>
