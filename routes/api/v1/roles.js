// @ts-check
'use strict'

/**
 * /api/v1/roles：角色管理（角色名稱、資料範圍、權限）
 * 需要 user.manage 權限。修改後立即生效（不必重新登入）。
 */

const express = require('express')
const { Op } = require('sequelize')
const db = require('../../../models')
const { requirePermission, getPrincipal } = require('../../../lib/auth/middleware')
const { audit } = require('../../../lib/audit')
const { notFound, forbidden, conflict } = require('../../../lib/errors')
const { ok, created, noContent } = require('../../../lib/respond')
const { z, parse, id, requiredText } = require('../../../lib/validate')
const {
  PERMISSIONS, DATA_SCOPES, isPermission, isDataScope,
  parsePermissions, serializePermissions, invalidateRoleCache
} = require('../../../lib/access')

const router = express.Router()
/**
 * @param {readonly string[]} keys
 * @returns {string}
 */
function permissionLabels (keys) {
  if (keys.length === 0) return '無'
  return keys.map(k => PERMISSIONS.find(p => p.key === k)?.label ?? k).join('、')
}

/**
 * @param {string} key
 * @returns {string}
 */
function scopeLabel (key) {
  return DATA_SCOPES.find(d => d.key === key)?.label ?? key
}

router.use(requirePermission('user.manage'))

const dataScope = z.string().refine(isDataScope, { message: '資料範圍不正確' })
const permissions = z.array(z.string().refine(isPermission, { message: '權限項目不正確' })).max(PERMISSIONS.length * 2)
const description = z.string().trim().max(200, '最多 200 字').nullable()

const RoleCreate = z.object({
  titleName: requiredText(50),
  description: description.optional(),
  dataScope,
  permissions
})
const RolePatch = RoleCreate.partial()

/**
 * 回傳給前端的角色
 * @typedef {object} RoleDto
 * @property {number} id
 * @property {string} titleName
 * @property {string | null} description
 * @property {string} dataScope
 * @property {string[]} permissions
 * @property {number} userCount 使用中（未停用）的帳號數
 * @property {number} disabledCount 已停用的帳號數
 */

/**
 * @param {import('../../../models/types').UserAuthAttrs} row
 * @param {Map<number, { active: number, disabled: number }>} counts
 * @returns {RoleDto}
 */
function toDto (row, counts) {
  const c = counts.get(row.id) ?? { active: 0, disabled: 0 }
  return {
    id: row.id,
    titleName: row.titleName,
    description: row.description ?? null,
    dataScope: row.dataScope ?? 'assigned',
    permissions: [...parsePermissions(row.permissions)],
    userCount: c.active,
    disabledCount: c.disabled
  }
}

/**
 * 各角色的帳號數
 * @returns {Promise<Map<number, { active: number, disabled: number }>>}
 */
async function userCounts () {
  const users = await db.UserData.findAll({ attributes: ['userauthId', 'isDisabled'], where: { id: { [Op.ne]: 1 } } })
  /** @type {Map<number, { active: number, disabled: number }>} */
  const map = new Map()
  for (const u of users) {
    const c = map.get(u.userauthId) ?? { active: 0, disabled: 0 }
    if (u.isDisabled === true) c.disabled++
    else c.active++
    map.set(u.userauthId, c)
  }
  return map
}

/**
 * 名稱不可重複
 * @param {string} titleName
 * @param {number} [exceptId]
 */
async function assertNameUnique (titleName, exceptId) {
  const dup = await db.UserAuth.findOne({ where: { titleName } })
  if (dup !== null && dup.id !== exceptId) throw conflict('角色名稱已存在')
}

/**
 * @param {number} roleId
 * @returns {Promise<RoleDto>}
 */
async function findRole (roleId) {
  const row = await db.UserAuth.findByPk(roleId)
  if (row === null) throw notFound()
  return toDto(row, await userCounts())
}

// 可設定的權限項目與資料範圍（畫面用）
router.get('/meta', (req, res) => {
  ok(res, { permissions: PERMISSIONS, dataScopes: DATA_SCOPES })
})

router.get('/', async (req, res) => {
  const [rows, counts] = await Promise.all([db.UserAuth.findAll({ order: [['id', 'ASC']] }), userCounts()])
  ok(res, rows.map(r => toDto(r, counts)), { total: rows.length })
})

router.get('/:id', async (req, res) => {
  ok(res, await findRole(parse(id, req.params.id)))
})

router.post('/', async (req, res) => {
  const body = parse(RoleCreate, req.body)
  await assertNameUnique(body.titleName)
  const row = await db.UserAuth.create({
    titleName: body.titleName,
    description: body.description ?? null,
    dataScope: body.dataScope,
    permissions: serializePermissions(body.permissions)
  })
  invalidateRoleCache()
  await audit(req, res, { action: 'create', resource: 'role', resourceId: row.id, summary: `${body.titleName}；權限：${permissionLabels(body.permissions)}` })
  created(res, `/api/v1/roles/${row.id}`, await findRole(row.id))
})

router.patch('/:id', async (req, res) => {
  const roleId = parse(id, req.params.id)
  const body = parse(RolePatch, req.body)
  const me = getPrincipal(res)
  const row = await db.UserAuth.findByPk(roleId)
  if (row === null) throw notFound()

  // 避免把自己鎖在外面：不可拿掉自己角色的「使用者與角色管理」
  if (roleId === me.role && body.permissions !== undefined && !body.permissions.includes('user.manage')) {
    throw forbidden('不可移除自己角色的「使用者與角色管理」權限')
  }
  if (body.titleName !== undefined) await assertNameUnique(body.titleName, roleId)

  // 操作紀錄：角色設定不是個人資料，權限記錄增減的項目
  /** @type {string[]} */
  const notes = []
  if (body.titleName !== undefined && body.titleName !== row.titleName) notes.push(`名稱 ${row.titleName} → ${body.titleName}`)
  if (body.description !== undefined && (body.description ?? '') !== (row.description ?? '')) notes.push('說明')
  if (body.dataScope !== undefined && body.dataScope !== row.dataScope) notes.push(`資料範圍 ${scopeLabel(row.dataScope ?? '')} → ${scopeLabel(body.dataScope)}`)
  if (body.permissions !== undefined) {
    const prev = parsePermissions(row.permissions)
    const next = new Set(body.permissions)
    const added = body.permissions.filter(k => !prev.has(k))
    const removed = [...prev].filter(k => !next.has(k))
    if (added.length > 0) notes.push(`新增權限：${permissionLabels(added)}`)
    if (removed.length > 0) notes.push(`移除權限：${permissionLabels(removed)}`)
  }
  const roleName = row.titleName

  /** @type {Partial<import('../../../models/types').UserAuthAttrs>} */
  const changes = {}
  if (body.titleName !== undefined) changes.titleName = body.titleName
  if (body.description !== undefined) changes.description = body.description
  if (body.dataScope !== undefined) changes.dataScope = body.dataScope
  if (body.permissions !== undefined) changes.permissions = serializePermissions(body.permissions)
  await row.update(changes)
  invalidateRoleCache()
  await audit(req, res, { action: 'update', resource: 'role', resourceId: roleId, summary: `${roleName}；${notes.length === 0 ? '未變更內容' : notes.join('；')}` })
  ok(res, await findRole(roleId))
})

// 刪除：仍有帳號（含停用）使用時不可刪
router.delete('/:id', async (req, res) => {
  const roleId = parse(id, req.params.id)
  const me = getPrincipal(res)
  if (roleId === me.role) throw forbidden('不可刪除自己所屬的角色')
  const row = await db.UserAuth.findByPk(roleId)
  if (row === null) throw notFound()
  const used = await db.UserData.count({ where: { userauthId: roleId } })
  if (used > 0) throw conflict(`仍有 ${used} 個帳號使用此角色，請先改派其他角色`)
  await row.destroy()
  invalidateRoleCache()
  await audit(req, res, { action: 'delete', resource: 'role', resourceId: roleId, summary: row.titleName })
  noContent(res)
})

module.exports = router
