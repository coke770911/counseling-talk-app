// @ts-check
/**
 * 個案相關頁面共用的資料型別（對應 /api/v1/cases 的回應）
 */

/**
 * @typedef {object} TalkSummary 清單展開列使用的晤談紀錄摘要
 * @property {number} id
 * @property {string} keyinUser
 * @property {string} keyinDate
 * @property {{ username: string } | null} [refkeyinUser]
 * @property {{ content: string } | null} [refProcess]
 * @property {{ content: string, colorValue: string | null } | null} [refLevel]
 */

/**
 * @typedef {object} CaseRow
 * @property {number} id
 * @property {string} memberUid
 * @property {string | null} memberName
 * @property {string | null} memberSex
 * @property {string | null} memberDept
 * @property {string | null} memberGrade
 * @property {string | null} memberClass
 * @property {string | null} [memberDeptFull]
 * @property {number | null} memberIdentity
 * @property {number | null} memberSource
 * @property {string | null} caseManage
 * @property {string | null} caseAssign
 * @property {boolean} isClose
 * @property {string} [isCloseName]
 * @property {string} createdAt
 * @property {string} updatedAt
 * @property {{ username: string } | null} [refcaseCreator]
 * @property {{ username: string } | null} [refcaseManage]
 * @property {{ username: string } | null} [refcaseAssign]
 * @property {{ content: string } | null} [refIdentity]
 * @property {{ content: string } | null} [refSource]
 * @property {TalkSummary[]} [hasTalkRecord]
 */

/**
 * @typedef {object} ClosureRecord
 * @property {number} id
 * @property {number} caseId
 * @property {number} closeReason
 * @property {string} keyinUser
 * @property {number[]} themes
 * @property {string | null} evaluationAnalysis
 * @property {string | null} targetAchievement
 * @property {string | null} processed
 * @property {string | null} futureAdvice
 * @property {string} createdAt
 * @property {string} updatedAt
 * @property {{ username: string } | null} [refkeyinUser]
 */

/**
 * @typedef {object} MemberBrief 個案建立時查詢的基本資料
 * @property {string} uid
 * @property {string} name
 * @property {string | null} sex
 * @property {string | null} dept
 * @property {string | null} grade
 * @property {string | null} class
 */

export {}
