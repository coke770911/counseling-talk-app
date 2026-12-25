// @ts-check
'use strict'

/**
 * 發送站內通知
 * - 收件者以帳號指定（系統中人員以帳號字串關聯），自動排除操作者本人、停用帳號、重複帳號
 * - 在交易中呼叫時，等交易 commit 後才寫入，避免回滾後仍留下通知
 * - 通知失敗只記錄，不影響主要操作
 */

const { Op, UniqueConstraintError } = require('sequelize')
const db = require('../models')

/**
 * @typedef {'case.assigned' | 'event.scheduled' | 'event.changed' | 'event.cancelled' | 'talk.overdue' | 'talk.today' | 'case.closed' | 'intake.requested'} NotificationType
 */

/**
 * @typedef {object} NotifyInput
 * @property {(string | null | undefined)[]} accounts 收件者帳號
 * @property {NotificationType} type
 * @property {string} title
 * @property {string} [body]
 * @property {string} [link] 站內路徑
 * @property {string} [dedupeKey] 同一收件者同一 key 只會有一筆
 * @property {string} [actorAccount] 操作者（不通知自己）
 * @property {import('sequelize').Transaction | null} [transaction]
 */

/**
 * @param {NotifyInput} input
 * @returns {Promise<number>} 實際寫入筆數
 */
async function write (input) {
  const accounts = [...new Set(input.accounts.filter(
    /** @returns {a is string} */ (a) => typeof a === 'string' && a !== '' && a !== input.actorAccount
  ))]
  if (accounts.length === 0) return 0
  const users = await db.UserData.findAll({ attributes: ['id'], where: { account: { [Op.in]: accounts }, isDisabled: false } })
  let count = 0
  for (const u of users) {
    try {
      await db.Notification.create({
        userId: u.id,
        type: input.type,
        title: input.title.slice(0, 200),
        body: input.body === undefined ? null : input.body.slice(0, 500),
        link: input.link ?? null,
        dedupeKey: input.dedupeKey ?? null,
        readAt: null
      })
      count += 1
    } catch (err) {
      if (err instanceof UniqueConstraintError) continue // 已通知過
      throw err
    }
  }
  return count
}

/**
 * @param {NotifyInput} input
 * @returns {void}
 */
function notify (input) {
  const run = () => {
    write(input).catch((/** @type {unknown} */ err) => console.error('[notify] 寫入通知失敗', err))
  }
  if (input.transaction) input.transaction.afterCommit(run)
  else run()
}

/**
 * 2026-12-19 14:30（台灣時間）
 * @param {Date} d
 * @returns {string}
 */
function formatTw (d) {
  const parts = new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(d)
  /** @param {string} t */
  const get = (t) => parts.find(x => x.type === t)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`
}

/**
 * YYYY-MM-DD（台灣時間）
 * @param {Date} d
 * @returns {string}
 */
function dateTw (d) {
  return formatTw(d).slice(0, 10)
}

module.exports = { notify, write, formatTw, dateTw }
