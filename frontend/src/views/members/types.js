// @ts-check
/**
 * 個案基本資料的型別（對應 /api/v1/members 的回應）
 */

/**
 * @typedef {object} Member
 * @property {number} id
 * @property {string} uid
 * @property {string} name
 * @property {string | null} cardId
 * @property {string | null} birthday YYYY-MM-DD（台灣時區）
 * @property {number | null} age
 * @property {string | null} sex
 * @property {boolean} marry
 * @property {string | null} dept
 * @property {string | null} grade
 * @property {string | null} class
 * @property {string | null} mobile
 * @property {string | null} tel
 * @property {string | null} email
 * @property {boolean} isContact
 * @property {string | null} address
 * @property {string | null} regaddress
 * @property {string | null} contactName
 * @property {string | null} contactRelation
 * @property {string | null} contactTel
 * @property {string | null} contactPhone
 * @property {string | null} creator
 * @property {string | null} editor
 * @property {string} createdAt
 * @property {string} updatedAt
 * @property {{ username: string } | null} [refCreator]
 * @property {{ username: string } | null} [refEditor]
 */

/**
 * 表單可編輯的欄位（字串欄位一律以空字串表示未填）
 * @typedef {object} MemberForm
 * @property {string} uid
 * @property {string} name
 * @property {string} cardId
 * @property {string} birthday
 * @property {string} sex
 * @property {boolean} marry
 * @property {string} dept
 * @property {string} grade
 * @property {string} class
 * @property {string} mobile
 * @property {string} tel
 * @property {string} email
 * @property {boolean} isContact
 * @property {string} address
 * @property {string} regaddress
 * @property {string} contactName
 * @property {string} contactRelation
 * @property {string} contactTel
 * @property {string} contactPhone
 */

/** @returns {MemberForm} */
export function emptyMemberForm () {
  return {
    uid: '', name: '', cardId: '', birthday: '', sex: '', marry: false,
    dept: '', grade: '', class: '', mobile: '', tel: '', email: '', isContact: false,
    address: '', regaddress: '', contactName: '', contactRelation: '', contactTel: '', contactPhone: ''
  }
}

/**
 * API 回應轉成表單值
 * @param {Member} m
 * @returns {MemberForm}
 */
export function memberToForm (m) {
  /** @param {string | null | undefined} v */
  const s = (v) => v ?? ''
  return {
    uid: m.uid, name: s(m.name), cardId: s(m.cardId), birthday: s(m.birthday), sex: s(m.sex), marry: Boolean(m.marry),
    dept: s(m.dept), grade: s(m.grade), class: s(m.class), mobile: s(m.mobile), tel: s(m.tel), email: s(m.email),
    isContact: Boolean(m.isContact), address: s(m.address), regaddress: s(m.regaddress), contactName: s(m.contactName),
    contactRelation: s(m.contactRelation), contactTel: s(m.contactTel), contactPhone: s(m.contactPhone)
  }
}

/**
 * 依生日（YYYY-MM-DD）計算足歲；格式不對回 null
 * @param {string} birthday
 * @param {Date} [now]
 * @returns {number | null}
 */
export function ageOf (birthday, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthday)
  if (m === null) return null
  const [by, bm, bd] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const ny = now.getFullYear()
  const nm = now.getMonth() + 1
  const nd = now.getDate()
  const age = ny - by - (nm < bm || (nm === bm && nd < bd) ? 1 : 0)
  return age >= 0 && age < 150 ? age : null
}
