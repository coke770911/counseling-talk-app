// @ts-check
'use strict'

/**
 * 各資料表的欄位型別（JSDoc），供 // @ts-check 的程式使用。
 * 這個檔案只有型別定義，執行時不做任何事。
 */

/**
 * @typedef {object} Timestamps
 * @property {Date} createdAt
 * @property {Date} updatedAt
 * @property {Date | null} [deletedAt]
 */

/**
 * @typedef {Timestamps & {
 *   id: number, account: string, password: string | null, username: string,
 *   color: string | null, textColor: string | null, userauthId: number,
 *   tokenVersion: number, isDisabled: boolean, isDisabledName?: string, updatedLocal?: string,
 *   UserAuth?: UserAuthAttrs
 * }} UserDataAttrs
 */

/** @typedef {Timestamps & { id: number, titleName: string, dataScope?: string, permissions?: string | null, description?: string | null }} UserAuthAttrs */

/**
 * @typedef {{
 *   id: number, userId: number, tokenHash: string, familyId: string,
 *   expiresAt: Date, rotatedAt: Date | null, revokedAt: Date | null, userAgent: string | null,
 *   createdAt: Date, updatedAt: Date
 * }} RefreshTokenAttrs
 */

/**
 * @typedef {{
 *   id: number, userId: number, type: string, title: string, body: string | null, link: string | null,
 *   dedupeKey: string | null, readAt: Date | null, clearedAt: Date | null, createdAt: Date, updatedAt: Date
 * }} NotificationAttrs
 */

/**
 * @typedef {{
 *   id: number, userId: number | null, account: string | null, username: string | null,
 *   action: string, resource: string, resourceId: string | null, summary: string | null,
 *   ip: string | null, userAgent: string | null, createdAt: Date
 * }} AuditLogAttrs
 */

/**
 * @typedef {Timestamps & {
 *   id: number, title: string, eventColor: string, isDisabled: boolean,
 *   isDisabledName?: string, updatedLocal?: string
 * }} RoomAttrs
 */

/**
 * @typedef {Timestamps & {
 *   id: number, title: string, content: string | null, caserecordId: number | null, caseAssign: string | null,
 *   roomId: number | null, talkId: number | null, start: Date, end: Date | null, allDay: boolean,
 *   creator: string, editor: string
 * }} CalendarAttrs
 */

/**
 * @typedef {Timestamps & {
 *   id: number, memberUid: string, memberName: string, memberSex: string | null, memberDept: string | null,
 *   memberGrade: string | null, memberClass: string | null, memberDeptFull?: string,
 *   memberIdentity: number, memberSource: number, caseCreator: string, caseManage: string | null,
 *   caseAssign: string | null, isAssign?: string, isClose: boolean, isCloseName?: string,
 *   createdLocal?: string, updatedLocal?: string
 * }} CaseRecordAttrs
 */

/**
 * @typedef {{
 *   id: number, requestId: string, memberUid: string, memberName: string, unitName: string | null, mobile: string,
 *   services: string[], topics: string[], tests: string[], preferredTimes: { start: string, end: string }[],
 *   status: 'pending' | 'scheduled' | 'cancelled', caseId: number | null, calendarId: number | null,
 *   handledBy: string | null, handledAt: Date | null, createdAt: Date, updatedAt: Date
 * }} IntakeRequestAttrs
 */

/**
 * @typedef {Timestamps & {
 *   id: number, caseId: number, keyinUser: string, keyinDate: Date, keyinDateLocal?: string,
 *   refProcessesId: number, refLevelId: number, refTheme: string, talkContent: string | null,
 *   processPlan: string | null, createdLocal?: string
 * }} TalkRecordAttrs
 */

/**
 * @typedef {Timestamps & {
 *   id: number, caseId: number, closeReason: number, keyinUser: string, refTheme: string,
 *   evaluationAnalysis: string | null, targetAchievement: string | null, processed: string | null, futureAdvice: string | null
 * }} CloseRecordAttrs
 */

/**
 * @typedef {Timestamps & {
 *   id: number, uid: string, cardId: string | null, name: string, birthday: Date | string | null, age?: number | null,
 *   sex: string | null, marry: boolean | null, dept: string | null, grade: string | null, class: string | null,
 *   deptfull?: string, mobile: string | null, tel: string | null, email: string | null, isContact: boolean | null,
 *   address: string | null, regaddress: string | null, contactName: string | null, contactRelation: string | null,
 *   contactTel: string | null, contactPhone: string | null, creator: string, editor: string, updatedLocal?: string
 * }} MemberAttrs
 */

/** @typedef {Timestamps & { id: number, content: string, memo?: string | null, colorValue?: string | null, parentId?: number | null }} RefAttrs */

/**
 * @template T
 * @typedef {import('sequelize').ModelStatic<import('sequelize').Model<T, Partial<T>> & T>} ModelOf
 */

/**
 * @typedef {object} DB
 * @property {ModelOf<UserDataAttrs>} UserData
 * @property {ModelOf<UserAuthAttrs>} UserAuth
 * @property {ModelOf<RefreshTokenAttrs>} RefreshToken
 * @property {ModelOf<NotificationAttrs>} Notification
 * @property {ModelOf<AuditLogAttrs>} AuditLog
 * @property {ModelOf<RoomAttrs>} Room
 * @property {ModelOf<CalendarAttrs>} Calendar
 * @property {ModelOf<CaseRecordAttrs>} CaseRecord
 * @property {ModelOf<TalkRecordAttrs>} TalkRecord
 * @property {ModelOf<IntakeRequestAttrs>} IntakeRequest
 * @property {ModelOf<CloseRecordAttrs>} CloseRecord
 * @property {ModelOf<MemberAttrs>} Member
 * @property {ModelOf<RefAttrs>} RefIdentity
 * @property {ModelOf<RefAttrs>} RefSource
 * @property {ModelOf<RefAttrs>} RefLevel
 * @property {ModelOf<RefAttrs>} RefProcess
 * @property {ModelOf<RefAttrs>} RefTheme
 * @property {ModelOf<RefAttrs>} RefCloseItem
 * @property {import('sequelize').Sequelize} sequelize
 * @property {typeof import('sequelize').Sequelize} Sequelize
 */

module.exports = {}
