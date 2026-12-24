// @ts-check
/**
 * 目前環境：後端在非正式環境時會在首頁加上 <meta name="app-environment">（lib/environment.js）
 */

/** @typedef {{ label: string, text: string }} EnvironmentInfo */

/** @type {Record<string, EnvironmentInfo>} */
const INFO = {
  test: { label: '測試環境', text: '目前連到測試資料庫，操作不會影響正式資料' }
}

/** @type {string} */
export const environmentKind = document.querySelector('meta[name="app-environment"]')?.getAttribute('content') ?? 'production'

/** 正式環境為 null（不顯示提醒） @type {EnvironmentInfo | null} */
export const environmentInfo = INFO[environmentKind] ?? null

/** 分頁標題前綴，正式環境為空字串 @type {string} */
export const titlePrefix = environmentInfo === null ? '' : `【${environmentInfo.label}】`

// 版面高度與提示訊息位置依此讓出提醒列的空間（styles/base.css）
if (environmentInfo !== null) document.documentElement.dataset.environment = environmentKind
