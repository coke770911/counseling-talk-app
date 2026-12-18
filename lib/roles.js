// @ts-check
'use strict'

/**
 * 角色代碼（對應 UserAuths.id）。
 * 名稱依程式實際行為命名（資料表內的 titleName 可能與此不同）：
 * - ADMIN：可看全部資料、可進「系統設定」與完整報表
 * - CASE_MANAGER：個管員，只看自己管理（caseManage）的個案
 * - COUNSELOR / INTERN：心理師，只看指派給自己（caseAssign）且未結案的個案
 */
const ROLE = Object.freeze({
  ADMIN: 1,
  CASE_MANAGER: 2,
  COUNSELOR: 3,
  INTERN: 4
})

/** 系統保留帳號（UserDatas.id = 1），不可在介面上編輯、不列入清單 */
const SYSTEM_USER_ID = 1

/** @typedef {typeof ROLE[keyof typeof ROLE]} RoleId */

/**
 * @param {number} role
 * @returns {boolean}
 */
function isCounselor (role) {
  return role === ROLE.COUNSELOR || role === ROLE.INTERN
}

module.exports = { ROLE, SYSTEM_USER_ID, isCounselor }
