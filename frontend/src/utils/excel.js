// @ts-check
/**
 * 匯出 Excel（.xlsx），取代舊版 Tabulator 的 download("xlsx")
 */
import writeXlsxFile from 'write-excel-file/browser'
import { api } from '../api/client.js'

/**
 * @typedef {object} ExcelColumn
 * @property {string} title 欄位標題
 * @property {string} key 資料屬性名稱
 * @property {number} [width] 欄寬（字元數）
 */

/**
 * @typedef {object} ExportAudit
 * @property {'report' | 'calendar' | 'user'} resource 操作紀錄的對象
 */

/**
 * @param {Record<string, unknown>[]} rows
 * @param {ExcelColumn[]} columns
 * @param {string} fileName 例如「晤談紀錄資料.xlsx」
 * @param {ExportAudit} [audit] 要寫入操作紀錄時指定
 * @returns {Promise<void>}
 */
export async function exportXlsx (rows, columns, fileName, audit) {
  /** @type {import('write-excel-file/browser').Row[]} */
  const data = [
    columns.map(c => ({ value: c.title, fontWeight: 'bold' })),
    ...rows.map(r => columns.map(c => {
      const v = r[c.key]
      if (v === null || v === undefined) return null
      if (typeof v === 'number') return { value: v, type: Number }
      return { value: String(v), type: String }
    }))
  ]
  await writeXlsxFile(data, {
    sheet: 'sheet',
    columns: columns.map(c => ({ width: c.width ?? 16 })),
    stickyRowsCount: 1
  }).toFile(fileName)
  if (audit !== undefined) {
    // 檔案在瀏覽器產生，由前端回報給操作紀錄；回報失敗不影響下載
    api.post('/audit-logs/exports', { resource: audit.resource, summary: `${fileName}，${rows.length} 筆` }).catch(() => {})
  }
}
