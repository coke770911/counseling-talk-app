<script setup>
// @ts-check
import ReportPage from './ReportPage.vue'
import { sum } from './stats.js'

const columns = [
  { title: '學號', key: 'stdno' },
  { title: '學院', key: 'coll_name' },
  { title: '部別', key: 'dept_type_name' },
  { title: '系所', key: 'dept_name' },
  { title: '性別', key: 'sex' },
  { title: '請假次數', key: 'psyCount' }
]

/** @param {Record<string, unknown>[]} rows */
const stats = (rows) => [
  { label: '請假學生數', value: rows.length },
  { label: '請假次數', value: sum(rows, 'psyCount') }
]
</script>

<template>
  <report-page
    title="心理假查詢"
    description="依學期查詢學生心理假紀錄（資料來源：教務系統）"
    endpoint="/reports/psy-leaves"
    mode="semester"
    :columns="columns"
    :stats="stats"
    file-name="心理假資料.xlsx"
  />
</template>
