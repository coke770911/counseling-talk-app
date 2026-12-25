'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')

/** 前端的圖表分組計算（純函式，不需要瀏覽器） */
const load = () => import('../frontend/src/views/reports/stats.js')

test('圖表分組：加總、由大到小、空值歸為「未填」', async () => {
  const { groupRows, sum } = await load()
  const rows = [{ d: '甲', n: 2 }, { d: '乙', n: '5' }, { d: '甲', n: 1 }, { d: null, n: 1 }, { d: ' ', n: 1 }]
  assert.deepEqual(groupRows(rows, { label: '系所', key: 'd' }, { label: '人次', unit: '人次', value: r => sum(r, 'n') }),
    [{ name: '乙', value: 5 }, { name: '甲', value: 3 }, { name: '未填', value: 2 }])
})

test('圖表分組：同一次晤談的多個主題不重複計算；可指定固定順序', async () => {
  const { groupRows, distinct } = await load()
  const rows = [{ id: 1, lv: '紅' }, { id: 1, lv: '紅' }, { id: 2, lv: '綠' }, { id: 3, lv: '紅' }]
  assert.deepEqual(groupRows(rows, { label: '燈號', key: 'lv', order: ['綠', '黃', '橙', '紅'] }, { label: '次數', unit: '次', value: r => distinct(r, 'id') }),
    [{ name: '綠', value: 1 }, { name: '紅', value: 2 }])
})

test('圖表分組：類別過多時合併，合計不變', async () => {
  const { groupRows, sum, MAX_BARS } = await load()
  const rows = Array.from({ length: 30 }, (_, i) => ({ d: `系${i}`, n: 30 - i }))
  const items = groupRows(rows, { label: '系所', key: 'd' }, { label: '人次', unit: '人次', value: r => sum(r, 'n') })
  assert.equal(items.length, MAX_BARS)
  assert.equal(items.at(-1).name, '其餘 11 項')
  assert.equal(items.reduce((a, b) => a + b.value, 0), sum(rows, 'n'))
})
