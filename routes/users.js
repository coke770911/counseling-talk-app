// @ts-check
'use strict'

/**
 * 使用者相關頁面（資料由 /api/v1/users 與 /api/v1/me 提供）
 */

const express = require('express')
const db = require('../models')
const { ROLE, SYSTEM_USER_ID } = require('../lib/roles')
const { requireRole, getPrincipal } = require('../lib/auth/middleware')
const { parse, z } = require('../lib/validate')

const router = express.Router()

// 個人化設定 modal（所有登入者）
router.get('/style', async (req, res) => {
  const p = getPrincipal(res)
  const user = await db.UserData.findOne({ attributes: ['color', 'textColor'], where: { id: p.id } })
  const UserData = { color: user?.color ?? '#198754', textColor: user?.textColor ?? '#ffffff' }
  res.render('users/style', { title: '諮商系統 個人化設定', UserData })
})

// 修改密碼 modal（所有登入者）
router.get('/pwd', (req, res) => {
  res.render('users/pwd', { title: '諮商系統 密碼修改' })
})

// 權限設定頁（限 ADMIN）
router.get('/view', requireRole(ROLE.ADMIN), (req, res) => {
  res.render('users/view', { title: '諮商系統 權限設定' })
})

// 新增 / 修改使用者 modal（id = 0 表示新增，限 ADMIN）
router.get('/detailed/:id', requireRole(ROLE.ADMIN), async (req, res) => {
  const userId = parse(z.coerce.number().int().min(0), req.params.id)
  const UserAuthList = await db.UserAuth.findAll({ attributes: ['id', 'titleName'], order: [['id', 'DESC']] })
  const found = userId === 0 || userId === SYSTEM_USER_ID
    ? null
    : await db.UserData.findOne({
      attributes: ['id', 'account', 'username', 'isDisabled', 'color', 'textColor', 'userauthId'],
      where: { id: userId }
    })
  const UserData = found === null
    ? { id: 0, account: '', username: '', color: '#0d6efd', textColor: '#000000', userauthId: 0, isDisabled: false }
    : { id: found.id, account: found.account, username: found.username, color: found.color, textColor: found.textColor, userauthId: found.userauthId, isDisabled: found.isDisabled }
  res.render('users/detailed', { title: '諮商系統 權限設定', UserAuthList, UserData })
})

module.exports = router
