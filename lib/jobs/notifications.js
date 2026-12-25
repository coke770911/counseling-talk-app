// @ts-check
'use strict'

/**
 * 通知相關的定時工作（由 bin/www 啟動，測試時不啟動）
 * 1. 晤談紀錄待填：排定的晤談已結束、該事件尚未連結紀錄，且負責心理師當天也沒有這個個案的紀錄 → 通知心理師
 *    每個行事曆事件只通知一次（dedupeKey），只檢查最近 7 天，避免上線時一次湧入大量舊通知
 * 2. 今日晤談：每天早上 7 點起，通知每位心理師當天排定晤談的個案，每人彙整成一則（dedupeKey 以日期區分，一天只發一次）
 * 3. 清除 90 天前的通知、3 年前的操作紀錄
 */

const { Op } = require('sequelize')
const db = require('../../models')
const { write, formatTw, dateTw } = require('../notify')

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const TW_OFFSET = 8 * HOUR // 台灣無日光節約時間
const LOOKBACK_DAYS = 7
const RETENTION_DAYS = 90
/** 今日晤談通知的發送時段（台灣時間，含起、不含迄）；7 點時程式沒在執行，中午前啟動仍會補發 */
const DAILY_START_HOUR = 7
const DAILY_END_HOUR = 12
const DAILY_CHECK_INTERVAL = 5 * 60 * 1000

/**
 * 台灣時間當天 00:00 對應的 UTC 時間
 * @param {Date} d
 * @returns {Date}
 */
function twDayStart (d) {
  return new Date(Math.floor((d.getTime() + TW_OFFSET) / DAY) * DAY - TW_OFFSET)
}

/**
 * @param {Date} [now]
 * @returns {Promise<number>} 新發出的通知數
 */
async function checkOverdueTalkRecords (now = new Date()) {
  const events = await db.Calendar.findAll({
    where: {
      caserecordId: { [Op.ne]: null },
      caseAssign: { [Op.ne]: null },
      // 尚未連結晤談紀錄（資料庫預設為 0，舊資料可能為 NULL）
      [Op.and]: [{ [Op.or]: [{ talkId: 0 }, { talkId: null }] }],
      [Op.or]: [
        { end: { [Op.lt]: now, [Op.gte]: new Date(now.getTime() - LOOKBACK_DAYS * DAY) } },
        { end: null, start: { [Op.lt]: new Date(now.getTime() - HOUR), [Op.gte]: new Date(now.getTime() - LOOKBACK_DAYS * DAY) } }
      ]
    },
    order: [['start', 'ASC']],
    limit: 500
  })
  let sent = 0
  for (const ev of events) {
    if (ev.caserecordId === null || ev.caseAssign === null) continue
    const caseRow = await db.CaseRecord.findOne({ where: { id: ev.caserecordId, isClose: false } })
    if (caseRow === null) continue
    const dayStart = twDayStart(ev.start)
    const hasRecord = await db.TalkRecord.count({
      where: {
        caseId: ev.caserecordId,
        keyinUser: ev.caseAssign,
        keyinDate: { [Op.gte]: dayStart, [Op.lt]: new Date(dayStart.getTime() + DAY) }
      }
    })
    if (hasRecord > 0) continue
    sent += await write({
      accounts: [ev.caseAssign],
      type: 'talk.overdue',
      title: `晤談紀錄待填：${caseRow.memberName ?? ''}`,
      body: `${formatTw(ev.start)} 的晤談尚未填寫紀錄`,
      link: `/talks/new?caseId=${ev.caserecordId}&calendarId=${ev.id}`,
      dedupeKey: `talk.overdue:${ev.id}`
    })
  }
  return sent
}

/**
 * 通知每位心理師今天排定晤談的個案（未連結個案、已結案或已刪除的個案不列入）。
 * 已結束的晤談也不列入：程式延後啟動而補發時，只列還沒結束的；沒有結束時間的以 1 小時計。
 * @param {Date} [now]
 * @returns {Promise<number>} 新發出的通知數
 */
async function sendTodayTalks (now = new Date()) {
  const dayStart = twDayStart(now)
  const events = await db.Calendar.findAll({
    where: {
      caserecordId: { [Op.gt]: 0 },
      caseAssign: { [Op.ne]: null },
      start: { [Op.gte]: dayStart, [Op.lt]: new Date(dayStart.getTime() + DAY) }
    },
    order: [['start', 'ASC'], ['id', 'ASC']]
  })
  const caseIds = [...new Set(events.map(ev => ev.caserecordId))].filter(/** @returns {v is number} */ (v) => v !== null)
  if (caseIds.length === 0) return 0
  const cases = await db.CaseRecord.findAll({ attributes: ['id', 'memberName'], where: { id: { [Op.in]: caseIds }, isClose: false } })
  const names = new Map(cases.map(c => [c.id, c.memberName ?? '']))

  /** 帳號 → 當天各場晤談 @type {Map<string, string[]>} */
  const agenda = new Map()
  for (const ev of events) {
    if (ev.caserecordId === null || ev.caseAssign === null || ev.caseAssign === '') continue
    const name = names.get(ev.caserecordId)
    if (name === undefined) continue
    const end = ev.end ?? new Date(ev.start.getTime() + HOUR)
    if (!ev.allDay && end <= now) continue
    const time = ev.allDay ? '全天' : formatTw(ev.start).slice(11)
    const list = agenda.get(ev.caseAssign) ?? []
    list.push(`${time} ${name}`)
    agenda.set(ev.caseAssign, list)
  }

  const today = dateTw(now)
  let sent = 0
  for (const [account, list] of agenda) {
    sent += await write({
      accounts: [account],
      type: 'talk.today',
      title: `今日晤談 ${list.length} 場`,
      body: list.join('、'),
      link: `/calendar?date=${today}`,
      dedupeKey: `talk.today:${today}`
    })
  }
  return sent
}

/** 已完成今日晤談通知的日期，避免同一天重複查詢 */
let dailyDoneDate = ''

/**
 * 在早上時段內且今天還沒處理過才發送
 * @param {Date} [now]
 * @returns {Promise<number>} 新發出的通知數
 */
async function runDaily (now = new Date()) {
  const hour = new Date(now.getTime() + TW_OFFSET).getUTCHours()
  const today = dateTw(now)
  if (hour < DAILY_START_HOUR || hour >= DAILY_END_HOUR || dailyDoneDate === today) return 0
  const sent = await sendTodayTalks(now)
  dailyDoneDate = today
  if (sent > 0) console.log(`[jobs] 今日晤談通知 ${sent} 則`)
  return sent
}

/**
 * @param {Date} [now]
 * @returns {Promise<number>} 刪除筆數
 */
async function purgeOldNotifications (now = new Date()) {
  return db.Notification.destroy({ where: { createdAt: { [Op.lt]: new Date(now.getTime() - RETENTION_DAYS * DAY) } } })
}

/** 操作紀錄保留 3 年 */
const AUDIT_RETENTION_YEARS = 3

/**
 * 清除超過保留期限的操作紀錄
 * @param {Date} [now]
 * @returns {Promise<number>} 刪除筆數
 */
async function purgeOldAuditLogs (now = new Date()) {
  const cutoff = new Date(now)
  cutoff.setFullYear(cutoff.getFullYear() - AUDIT_RETENTION_YEARS)
  return db.AuditLog.destroy({ where: { createdAt: { [Op.lt]: cutoff } } })
}

async function runOnce () {
  try {
    const sent = await checkOverdueTalkRecords()
    const purged = await purgeOldNotifications()
    const purgedAudit = await purgeOldAuditLogs()
    if (sent > 0 || purged > 0 || purgedAudit > 0) {
      console.log(`[jobs] 晤談紀錄待填通知 ${sent} 則、清除舊通知 ${purged} 則、清除舊操作紀錄 ${purgedAudit} 筆`)
    }
  } catch (err) {
    console.error('[jobs] 通知定時工作失敗', err)
  }
}

/** 失敗時不標記完成，5 分鐘後會再試 */
function runDailySafely () {
  runDaily().catch((/** @type {unknown} */ err) => console.error('[jobs] 今日晤談通知失敗', err))
}

/** 啟動：30 秒後第一次執行，之後每小時一次；今日晤談每 5 分鐘檢查是否到了發送時段 */
function startNotificationJobs () {
  setTimeout(runDailySafely, 30_000).unref()
  setInterval(runDailySafely, DAILY_CHECK_INTERVAL).unref()
  setTimeout(() => { void runOnce() }, 30_000).unref()
  setInterval(() => { void runOnce() }, HOUR).unref()
}

module.exports = { startNotificationJobs, checkOverdueTalkRecords, sendTodayTalks, runDaily, purgeOldNotifications, purgeOldAuditLogs, twDayStart }
