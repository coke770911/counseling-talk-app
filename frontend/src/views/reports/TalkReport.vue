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

/** @type {import('./stats.js').ChartConfig} */
const chart = {
  dimensions: [
    { label: '主題', key: 'main_content', note: '一次晤談可有多個主題，各項加總會大於晤談次數' },
    { label: '主題子項', key: 'sub_content', note: '一次晤談可有多個主題，各項加總會大於晤談次數' },
    { label: '危機評估', key: 'tk_level', order: ['綠', '黃', '橙', '紅'] },
    { label: '處理方式', key: 'ProcesseText' },
    { label: '晤談心理師', key: 'username' },
    { label: '系所', key: 'dept_name' },
    { label: '學院', key: 'coll_name' },
    { label: '部別', key: 'dept_type_name' },
    { label: '性別', key: 'sex' }
  ],
  measures: [
    { label: '晤談次數', unit: '次', value: (rows) => distinct(rows, 'tk_id') },
    { label: '個案數', unit: '案', value: (rows) => distinct(rows, 'caseId') }
  ]
}
</script>

<template>
  <report-page
    title="晤談紀錄查詢"
    description="依晤談日期查詢晤談紀錄原始資料（每個主題子項一列）"
    endpoint="/reports/talk-records"
    :columns="columns"
    :stats="stats"
    :chart="chart"
    file-name="晤談紀錄資料.xlsx"
  />
</template>
