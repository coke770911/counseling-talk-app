// @ts-check
'use strict'

/**
 * 角色權限：每個角色（UserAuths）有一個「資料範圍」與一組「權限」。
 * 權限項目固定在程式中（程式只認得這些），角色與勾選內容由「角色管理」維護。
 */

const db = require('../models')

/** 可設定的權限項目 */
const PERMISSIONS = /** @type {const} */ ([
  { key: 'case.create', group: '個案', label: '新增個案' },
  { key: 'case.edit', group: '個案', label: '修改個案（改派心理師、個管員等）' },
  { key: 'case.delete', group: '個案', label: '刪除個案' },
  { key: 'case.close', group: '個案', label: '填寫結案紀錄（結案）' },
  { key: 'intake.manage', group: '個案', label: '處理學生預約（收到通知、安排初談）' },
  { key: 'talk.manageAll', group: '晤談紀錄', label: '修改／刪除他人的晤談紀錄（含已結案個案）' },
  { key: 'event.manageAll', group: '行事曆', label: '修改／刪除所有行事曆事件' },
  { key: 'report.full', group: '統計資料', label: '完整報表（晤談紀錄、個案紀錄、心理假）' },
  { key: 'room.manage', group: '系統設定', label: '空間設定' },
  { key: 'user.manage', group: '系統設定', label: '使用者與角色管理' },
  { key: 'audit.view', group: '系統設定', label: '查看操作紀錄' }
])

/** @typedef {typeof PERMISSIONS[number]['key']} Permission */

/** 資料範圍 */
const DATA_SCOPES = /** @type {const} */ ([
  { key: 'all', label: '全部個案' },
  { key: 'managed', label: '自己擔任個管員的個案' },
  { key: 'assigned', label: '指派給自己且未結案的個案（晤談紀錄只看自己輸入的）' }
])

/** @typedef {typeof DATA_SCOPES[number]['key']} DataScope */

/**
 * 一個角色的權限設定
 * @typedef {object} RoleAccess
 * @property {number} roleId
 * @property {string} titleName
 * @property {DataScope} dataScope
 * @property {Set<Permission>} permissions
 */

/** @type {ReadonlySet<string>} */
const PERMISSION_KEYS = new Set(PERMISSIONS.map(p => p.key))
/** @type {ReadonlySet<string>} */
const SCOPE_KEYS = new Set(DATA_SCOPES.map(s => s.key))

/**
 * @param {string} key
 * @returns {key is Permission}
 */
function isPermission (key) { return PERMISSION_KEYS.has(key) }

/**
 * @param {string} key
 * @returns {key is DataScope}
 */
function isDataScope (key) { return SCOPE_KEYS.has(key) }

/**
 * 資料庫存的權限字串（逗號分隔）轉成集合；不認得的項目略過
 * @param {string | null | undefined} raw
 * @returns {Set<Permission>}
 */
function parsePermissions (raw) {
  /** @type {Set<Permission>} */
  const set = new Set()
  for (const s of String(raw ?? '').split(',')) {
    const k = s.trim()
    if (isPermission(k)) set.add(k)
  }
  return set
}

/**
 * 權限集合轉成資料庫字串（依 PERMISSIONS 順序）
 * @param {Iterable<string>} keys
 * @returns {string}
 */
function serializePermissions (keys) {
  const set = new Set(keys)
  return PERMISSIONS.filter(p => set.has(p.key)).map(p => p.key).join(',')
}

/** 角色設定快取（角色很少，修改時會清除；多台伺服器時最多延遲 TTL） */
const TTL_MS = 30 * 1000
/** @type {Map<number, { value: RoleAccess | null, at: number }>} */
const cache = new Map()

/** 角色有異動時清除快取 */
function invalidateRoleCache () { cache.clear() }

/**
 * 讀取角色權限；角色不存在（或已刪除）回 null
 * @param {number} roleId
 * @returns {Promise<RoleAccess | null>}
 */
async function loadRoleAccess (roleId) {
  const hit = cache.get(roleId)
  if (hit !== undefined && Date.now() - hit.at < TTL_MS) return hit.value
  const row = await db.UserAuth.findByPk(roleId, { attributes: ['id', 'titleName', 'dataScope', 'permissions'] })
  /** @type {RoleAccess | null} */
  let value = null
  if (row !== null) {
    const scope = String(row.get('dataScope') ?? '')
    value = {
      roleId: row.id,
      titleName: String(row.get('titleName') ?? ''),
      // 未知的範圍值一律當成最小範圍
      dataScope: isDataScope(scope) ? scope : 'assigned',
      permissions: parsePermissions(/** @type {string | null} */ (row.get('permissions')))
    }
  }
  cache.set(roleId, { value, at: Date.now() })
  return value
}

module.exports = {
  PERMISSIONS,
  DATA_SCOPES,
  isPermission,
  isDataScope,
  parsePermissions,
  serializePermissions,
  loadRoleAccess,
  invalidateRoleCache
}
