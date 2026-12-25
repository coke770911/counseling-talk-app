<script setup>
// @ts-check
import ReportPage from './ReportPage.vue'
import { sum } from './stats.js'

const columns = [
  { title: '學院', key: 'coll_name' },
  { title: '部別', key: 'dept_type_name' },
  { title: '系所', key: 'dept_name' },
  { title: '年級', key: 'memberGrade' },
  { title: '性別', key: 'memberSex' },
  { title: '服務人數', key: 'countPop' },
  { title: '服務人次', key: 'sumPop' }
]

/** @param {Record<string, unknown>[]} rows */
const stats = (rows) => [
  { label: '服務人數', value: sum(rows, 'countPop') },
  { label: '服務人次', value: sum(rows, 'sumPop') },
  { label: '資料列', value: rows.length }
]

/** @type {import('./stats.js').ChartConfig} */
const chart = {
  dimensions: [
    { label: '系所', key: 'dept_name' },
    { label: '學院', key: 'coll_name' },
    { label: '部別', key: 'dept_type_name' },
    { label: '年級', key: 'memberGrade', order: ['1', '2', '3', '4', '5'] },
    { label: '性別', key: 'memberSex' }
  ],
  measures: [
    { label: '服務人次', unit: '人次', value: (rows) => sum(rows, 'sumPop') },
    { label: '服務人數', unit: '人', value: (rows) => sum(rows, 'countPop') }
  ]
}
</script>

<template>
  <report-page
    title="學群系所統計"
    description="依學群、系所統計諮商人數與人次"
    endpoint="/reports/dept-talk-counts"
    :columns="columns"
    :row-number="false"
    :stats="stats"
    :chart="chart"
    file-name="學群系所統計諮商人數人次.xlsx"
  />
</template>
