'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { patchDefinition, unpatchDefinition, toAlter, isPatched } = require('../lib/reportProcs')

const CASE_PROC = `CREATE PROCEDURE [dbo].[getCaseAllRecord]
  @sdate date = '2024-08-01',
  @edate date = '2024-12-23'
AS
BEGIN
  SELECT cr.id FROM CaseRecords cr LEFT JOIN TalkRecords AS tk ON tk.caseId = cr.id
  WHERE cr.deletedAt IS NULL AND CAST(tk.keyinDate AS DATETIME)
     BETWEEN @sdate AND @edate
END`

test('報表預存程序修正：結束日整天、排除已刪除；可重複執行、可還原', () => {
  const patched = patchDefinition('getCaseAllRecord', CASE_PROC)
  assert.ok(isPatched(patched))
  assert.match(patched, /tk\.deletedAt IS NULL/)
  assert.match(patched, /< DATEADD\(DAY, 1, CAST\(@edate AS DATETIME\)\)/)
  assert.doesNotMatch(patched, /BETWEEN @sdate AND @edate/)
  // 已修正的不會再改一次
  assert.equal(patchDefinition('getCaseAllRecord', patched), patched)
  // 還原後只剩空白差異
  assert.equal(unpatchDefinition('getCaseAllRecord', patched).replace(/\s+/g, ' '), CASE_PROC.replace(/\s+/g, ' '))
  assert.match(toAlter(patched), /^ALTER PROCEDURE/)
})

test('定義對不上時不修改（丟錯）；其他預存程序不受影響', () => {
  assert.throws(() => patchDefinition('getCaseAllRecord', 'CREATE PROCEDURE x AS SELECT 1'), /找不到要修改的片段/)
  assert.equal(patchDefinition('otherProc', 'CREATE PROCEDURE x AS SELECT 1'), 'CREATE PROCEDURE x AS SELECT 1')
})
