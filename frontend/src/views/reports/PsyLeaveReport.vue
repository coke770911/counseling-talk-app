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

/** @type {import('./stats.js').ChartConfig} */
const chart = {
  dimensions: [
    { label: '系所', key: 'dept_name' },
    { label: '學院', key: 'coll_name' },
    { label: '部別', key: 'dept_type_name' },
    { label: '性別', key: 'sex' }
  ],
  measures: [
    { label: '請假次數', unit: '次', value: (rows) => sum(rows, 'psyCount') },
    { label: '請假學生數', unit: '人', value: (rows) => rows.length }
  ]
}
</script>

<template>
  <report-page
    title="心理假查詢"
    description="依學期查詢學生心理假紀錄（資料來源：教務系統）"
    endpoint="/reports/psy-leaves"
    mode="semester"
    :columns="columns"
    :stats="stats"
    :chart="chart"
    file-name="心理假資料.xlsx"
  />
</template>
