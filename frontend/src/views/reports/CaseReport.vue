<script setup>
// @ts-check
import ReportPage from './ReportPage.vue'
import { distinct } from './stats.js'

const columns = [
  { title: '個案編號', key: 'caseId' },
  { title: '學院', key: 'coll_name' },
  { title: '部別', key: 'dept_type_name' },
  { title: '系所', key: 'dept_name' },
  { title: '年級', key: 'caseDegree' },
  { title: '性別', key: 'caseSex' },
  { title: '個案身份', key: 'caseType' },
  { title: '個案來源', key: 'caseSource' },
  { title: '開案心理師', key: 'caseCreateUser' },
  { title: '個管心理師', key: 'caseManageUser' },
  { title: '指派心理師', key: 'caseProcessUser' }
]

/** @param {Record<string, unknown>[]} rows */
const stats = (rows) => [
  { label: '個案數', value: distinct(rows, 'caseId') },
  { label: '資料列', value: rows.length }
]

/** @type {import('./stats.js').ChartConfig} */
const chart = {
  dimensions: [
    { label: '個案來源', key: 'caseSource' },
    { label: '個案身份', key: 'caseType' },
    { label: '系所', key: 'dept_name' },
    { label: '學院', key: 'coll_name' },
    { label: '部別', key: 'dept_type_name' },
    { label: '性別', key: 'caseSex' },
    { label: '指派心理師', key: 'caseProcessUser' }
  ],
  measures: [
    { label: '個案數', unit: '案', value: (rows) => distinct(rows, 'caseId') }
  ]
}
</script>

<template>
  <report-page
    title="個案紀錄查詢"
    description="依開案日期查詢個管開案原始資料"
    endpoint="/reports/cases"
    :columns="columns"
    :stats="stats"
    :chart="chart"
    file-name="個管開案原始資料.xlsx"
  />
</template>
