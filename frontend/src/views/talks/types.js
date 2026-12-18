// @ts-check
/**
 * 晤談紀錄頁面共用的資料型別（對應 /api/v1/talk-records 的回應）
 */

/**
 * @typedef {object} TalkCaseBrief 紀錄所屬個案（清單與單筆回應內含）
 * @property {number} id
 * @property {string} memberUid
 * @property {string | null} memberName
 * @property {string | null} memberSex
 * @property {string | null} memberDept
 * @property {string | null} memberGrade
 * @property {string | null} memberClass
 * @property {string | null} [memberDeptFull]
 * @property {string | null} caseManage
 * @property {string | null} caseAssign
 * @property {boolean} isClose
 */

/**
 * @typedef {object} TalkRecord
 * @property {number} id
 * @property {number} caseId
 * @property {string} keyinUser
 * @property {string} keyinDate
 * @property {number} refProcessesId
 * @property {number} refLevelId
 * @property {string | null} refTheme 逗號分隔的主題 id
 * @property {string | null} talkContent
 * @property {string | null} processPlan
 * @property {string} createdAt
 * @property {string} updatedAt
 * @property {TalkCaseBrief} refCase
 * @property {{ username: string } | null} [refkeyinUser]
 * @property {{ content: string } | null} [refProcess]
 * @property {{ content: string, colorValue: string | null } | null} [refLevel]
 */

/**
 * 系所＋年級＋班級
 * @param {Pick<TalkCaseBrief, 'memberDept' | 'memberGrade' | 'memberClass'> & { memberDeptFull?: string | null }} c
 * @returns {string}
 */
export function deptFull (c) {
  if (c.memberDeptFull) return c.memberDeptFull
  return `${c.memberDept ?? ''}${c.memberGrade ?? ''}${c.memberClass ?? ''}`
}

/**
 * 主題欄位（逗號分隔字串）轉成 id 陣列
 * @param {string | null | undefined} v
 * @returns {number[]}
 */
export function parseThemeIds (v) {
  if (!v) return []
  return v.split(',').map(s => Number(s.trim())).filter(n => Number.isInteger(n) && n > 0)
}
