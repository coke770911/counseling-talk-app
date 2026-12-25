// @ts-check
/**
 * 學生預約的型別（後端 /api/v1/intake-requests）
 */

/**
 * @typedef {object} IntakeRequest
 * @property {number} id
 * @property {string} memberUid 學號／帳號
 * @property {string} memberName
 * @property {string | null} unitName 班級／單位
 * @property {string} mobile
 * @property {string[]} services 預約項目
 * @property {string[]} topics 想探討的主題
 * @property {string[]} tests 想嘗試的心理測驗
 * @property {{ start: string, end: string }[]} preferredTimes
 * @property {'pending' | 'scheduled' | 'cancelled'} status
 * @property {string} createdAt
 */

/**
 * @typedef {object} IntakeDetail
 * @property {IntakeRequest} request
 * @property {{ name: string, sex: string | null, dept: string | null, grade: string | null, class: string | null } | null} student
 * @property {{ id: number, caseAssign: string | null, refcaseAssign: { username: string } | null, refcaseManage: { username: string } | null, refSource: { content: string } | null } | null} openCase
 */

export {}
