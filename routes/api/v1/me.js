// @ts-check
'use strict'

/**
 * /api/v1/me：目前登入者的個人設定
 */

const express = require('express')
const { legacyHash } = require('../../../lib/password')
const db = require('../../../models')
const tokens = require('../../../lib/auth/tokens')
const { getPrincipal } = require('../../../lib/auth/middleware')
const { notFound } = require('../../../lib/errors')
const { ok, noContent } = require('../../../lib/respond')
const { z, parse, color } = require('../../../lib/validate')

const router = express.Router()

// 站內通知
router.use('/notifications', require('./notifications'))

const PreferencesBody = z.object({
  color,
  textColor: color
})

const PasswordBody = z.object({
  password: z.string().min(8, '密碼至少 8 個字元').max(100),
  confirmPassword: z.string()
}).refine(v => v.password === v.confirmPassword, { message: '兩次輸入的密碼不一致', path: ['confirmPassword'] })

// 取得個人化設定
router.get('/preferences', async (req, res) => {
  const p = getPrincipal(res)
  const user = await db.UserData.findOne({ attributes: ['color', 'textColor'], where: { id: p.id } })
  if (user === null) throw notFound()
  ok(res, { color: user.color, textColor: user.textColor })
})

// 修改個人化設定（行事曆顏色）
router.patch('/preferences', async (req, res) => {
  const p = getPrincipal(res)
  const body = parse(PreferencesBody, req.body)
  const [affected] = await db.UserData.update(body, { where: { id: p.id } })
  if (affected === 0) throw notFound()
  ok(res, body)
})

// 修改本機密碼：其他裝置的登入全部失效，目前裝置重新簽發
router.put('/password', async (req, res) => {
  const p = getPrincipal(res)
  const body = parse(PasswordBody, req.body)
  await db.sequelize.transaction(async (transaction) => {
    const [affected] = await db.UserData.update({ password: legacyHash(body.password) }, { where: { id: p.id }, transaction })
    if (affected === 0) throw notFound()
    await tokens.revokeAllForUser(p.id, transaction)
  })
  const user = await db.UserData.findOne({ include: db.UserAuth, where: { id: p.id } })
  if (user === null) throw notFound()
  await tokens.issueLoginTokens(res, user.get({ plain: true }), req.get('user-agent'))
  noContent(res)
})

module.exports = router
