// @ts-check
'use strict'

/**
 * /api/v1/users：使用者帳號管理（全部限 ADMIN）
 */

const express = require('express')
const { Op } = require('sequelize')
const db = require('../../../models')
const { SYSTEM_USER_ID } = require('../../../lib/roles')
const { loadRoleAccess } = require('../../../lib/access')
const { requirePermission, getPrincipal } = require('../../../lib/auth/middleware')
const { audit, changedFields, changeSummary } = require('../../../lib/audit')
const { revokeAllForUser } = require('../../../lib/auth/tokens')
const { legacyHash } = require('../../../lib/password')
const { notFound, conflict, forbidden, unprocessable } = require('../../../lib/errors')
const { ok, created } = require('../../../lib/respond')
const { z, parse, id, bool, requiredText, color } = require('../../../lib/validate')

const router = express.Router()

router.use(requirePermission('user.manage'))

/** 回傳給前端的欄位（不含密碼雜湊） */
const PUBLIC_ATTRS = /** @type {const} */ (['id', 'account', 'username', 'color', 'textColor', 'userauthId', 'isDisabled', 'isDisabledName', 'updatedAt', 'updatedLocal'])

/** 密碼：空字串視為未提供 */
const optionalPassword = z.string().max(100).optional()
  .transform(v => (v === undefined || v === '' ? undefined : v))
  .pipe(z.string().min(8, '密碼至少 8 個字元').optional())

const UserCreate = z.object({
  account: requiredText(20).regex(/^[A-Za-z0-9._-]+$/, '帳號只能包含英數字與 . _ -'),
  username: requiredText(20),
  password: optionalPassword,
  color: color.default('#198754'),
  textColor: color.default('#ffffff'),
  userauthId: z.coerce.number().int().positive(),
  isDisabled: bool.default(false)
})

const UserPatch = z.object({
  username: requiredText(20),
  password: optionalPassword,
  color,
  textColor: color,
  userauthId: z.coerce.number().int().positive(),
  isDisabled: bool
}).partial()

/**
 * 角色必須存在
 * @param {number} roleId
 */
async function assertRoleExists (roleId) {
  const role = await db.UserAuth.findByPk(roleId)
  if (role === null) throw unprocessable('使用者權限不存在')
}

/**
 * 查詢單一使用者（排除系統帳號）
 * @param {number} userId
 */
async function findUser (userId) {
  if (userId === SYSTEM_USER_ID) return null
  return db.UserData.findOne({
    attributes: [...PUBLIC_ATTRS],
    include: [{ model: db.UserAuth, attributes: ['id', 'titleName'] }],
    where: { id: userId }
  })
}

// 角色清單（需在 /:id 之前）
router.get('/roles', async (req, res) => {
  const rows = await db.UserAuth.findAll({ attributes: ['id', 'titleName'], order: [['id', 'DESC']] })
  ok(res, rows)
})

router.get('/', async (req, res) => {
  const rows = await db.UserData.findAll({
    attributes: [...PUBLIC_ATTRS],
    include: [{ model: db.UserAuth, attributes: ['id', 'titleName'] }],
    where: { id: { [Op.ne]: SYSTEM_USER_ID } },
    order: [['id', 'ASC']]
  })
  ok(res, rows, { total: rows.length })
})

/** 操作紀錄：使用者欄位名稱 */
const USER_FIELD_LABELS = {
  username: '姓名', color: '行事曆顏色', textColor: '文字顏色', userauthId: '角色', isDisabled: '停用狀態'
}

router.get('/:id', async (req, res) => {
  const user = await findUser(parse(id, req.params.id))
  if (user === null) throw notFound()
  ok(res, user)
})

router.post('/', async (req, res) => {
  const body = parse(UserCreate, req.body)
  await assertRoleExists(body.userauthId)
  const dup = await db.UserData.findOne({ where: { account: body.account } })
  if (dup !== null) throw conflict('帳號已存在')
  const user = await db.UserData.create({
    account: body.account,
    username: body.username,
    password: body.password === undefined ? null : legacyHash(body.password),
    color: body.color,
    textColor: body.textColor,
    userauthId: body.userauthId,
    isDisabled: body.isDisabled,
    tokenVersion: 0
  })
  const fresh = await findUser(user.id)
  await audit(req, res, { action: 'create', resource: 'user', resourceId: user.id, summary: `帳號 ${body.account}，角色 ${body.userauthId}` })
  created(res, `/api/v1/users/${user.id}`, fresh)
})

router.patch('/:id', async (req, res) => {
  const userId = parse(id, req.params.id)
  if (userId === SYSTEM_USER_ID) throw forbidden('系統帳號不可修改')
  const body = parse(UserPatch, req.body)
  const me = getPrincipal(res)

  // 避免管理者把自己鎖在外面
  if (userId === me.id) {
    if (body.isDisabled === true) throw forbidden('不可停用自己的帳號')
    if (body.userauthId !== undefined && body.userauthId !== me.role) {
      const target = await loadRoleAccess(body.userauthId)
      if (target !== null && !target.permissions.has('user.manage')) throw forbidden('不可把自己改成沒有「使用者與角色管理」權限的角色')
    }
  }
  if (body.userauthId !== undefined) await assertRoleExists(body.userauthId)

  /** @type {string[]} */
  let fields = []
  /** @type {string} */
  let account = ''
  await db.sequelize.transaction(async (transaction) => {
    const user = await db.UserData.findOne({ where: { id: userId }, transaction })
    if (user === null) throw notFound()
    account = user.account
    // 密碼只記「有修改」，不比對內容
    fields = changedFields(user.get({ plain: true }), { ...body, password: undefined }, USER_FIELD_LABELS)
    if (body.password !== undefined) fields.push('密碼')

    /** @type {Partial<import('../../../models/types').UserDataAttrs>} */
    const changes = {}
    if (body.username !== undefined) changes.username = body.username
    if (body.color !== undefined) changes.color = body.color
    if (body.textColor !== undefined) changes.textColor = body.textColor
    if (body.userauthId !== undefined) changes.userauthId = body.userauthId
    if (body.isDisabled !== undefined) changes.isDisabled = body.isDisabled
    if (body.password !== undefined) changes.password = legacyHash(body.password)

    const securityChanged =
      (body.userauthId !== undefined && body.userauthId !== user.userauthId) ||
      (body.isDisabled === true && user.isDisabled !== true) ||
      body.password !== undefined

    await user.update(changes, { transaction })
    // 改角色、停用、改密碼：既有登入全部失效
    if (securityChanged) await revokeAllForUser(userId, transaction)
  })
  await audit(req, res, { action: 'update', resource: 'user', resourceId: userId, summary: `帳號 ${account}；${changeSummary(fields)}` })

  ok(res, await findUser(userId))
})

module.exports = router
