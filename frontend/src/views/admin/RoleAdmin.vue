<script setup>
// @ts-check
import { ref, computed, h, onMounted } from 'vue'
import {
  NCard, NButton, NDataTable, NModal, NForm, NFormItem, NInput, NRadioGroup, NRadio, NCheckbox, NCheckboxGroup,
  NSpace, NTag, NIcon, NAlert, NTooltip, useMessage, useDialog
} from 'naive-ui'
import { Plus, Pencil, Trash } from '@vicons/tabler'
import { api, ApiError, errorMessage } from '../../api/client.js'
import { auth, loadCurrentUser } from '../../auth.js'

/**
 * @typedef {object} Role
 * @property {number} id
 * @property {string} titleName
 * @property {string | null} description
 * @property {string} dataScope
 * @property {string[]} permissions
 * @property {number} userCount
 * @property {number} disabledCount
 */
/** @typedef {{ key: string, group: string, label: string }} PermissionMeta */
/** @typedef {{ key: string, label: string }} ScopeMeta */

const message = useMessage()
const dialog = useDialog()

/** @type {import('vue').Ref<Role[]>} */
const roles = ref([])
/** @type {import('vue').Ref<PermissionMeta[]>} */
const permissionMeta = ref([])
/** @type {import('vue').Ref<ScopeMeta[]>} */
const scopeMeta = ref([])
const loading = ref(false)

/** 權限依分組排列 */
const permissionGroups = computed(() => {
  /** @type {Map<string, PermissionMeta[]>} */
  const map = new Map()
  for (const p of permissionMeta.value) {
    const list = map.get(p.group) ?? []
    list.push(p)
    map.set(p.group, list)
  }
  return [...map.entries()].map(([group, items]) => ({ group, items }))
})

/** @param {string} key */
const scopeLabel = (key) => scopeMeta.value.find(s => s.key === key)?.label ?? key
/** @param {string} key */
const permLabel = (key) => permissionMeta.value.find(p => p.key === key)?.label ?? key

async function load () {
  loading.value = true
  try {
    const [list, meta] = await Promise.all([api.get('/roles'), permissionMeta.value.length === 0 ? api.get('/roles/meta') : null])
    roles.value = /** @type {Role[]} */ (list.data)
    if (meta !== null) {
      const m = /** @type {{ permissions: PermissionMeta[], dataScopes: ScopeMeta[] }} */ (meta.data)
      permissionMeta.value = m.permissions
      scopeMeta.value = m.dataScopes
    }
  } catch (err) {
    message.error(errorMessage(err, '無法讀取角色清單'))
  } finally {
    loading.value = false
  }
}
onMounted(load)

// ---- 新增／修改 ----
const showForm = ref(false)
/** @type {import('vue').Ref<Role | null>} 修改中的角色；null 表示新增 */
const editing = ref(null)
const form = ref({ titleName: '', description: '', dataScope: 'assigned', permissions: /** @type {string[]} */ ([]) })
const saving = ref(false)
const formError = ref('')
/** @type {import('vue').Ref<Record<string, string>>} */
const fieldErrors = ref({})

/** 修改的是自己的角色：不可拿掉「使用者與角色管理」 */
const isOwnRole = computed(() => editing.value !== null && editing.value.id === auth.user?.role)

function openCreate () {
  editing.value = null
  form.value = { titleName: '', description: '', dataScope: 'assigned', permissions: [] }
  formError.value = ''
  fieldErrors.value = {}
  showForm.value = true
}

/** @param {Role} role */
function openEdit (role) {
  editing.value = role
  form.value = { titleName: role.titleName, description: role.description ?? '', dataScope: role.dataScope, permissions: [...role.permissions] }
  formError.value = ''
  fieldErrors.value = {}
  showForm.value = true
}

async function onSubmit () {
  if (saving.value) return
  formError.value = ''
  fieldErrors.value = {}
  const f = form.value
  if (f.titleName.trim() === '') { fieldErrors.value = { titleName: '請輸入角色名稱' }; return }
  if (isOwnRole.value && !f.permissions.includes('user.manage')) {
    formError.value = '不可移除自己角色的「使用者與角色管理」權限'
    return
  }
  saving.value = true
  const body = {
    titleName: f.titleName.trim(),
    description: f.description.trim() === '' ? null : f.description.trim(),
    dataScope: f.dataScope,
    permissions: f.permissions
  }
  try {
    if (editing.value === null) {
      await api.post('/roles', body)
      message.success('已新增角色')
    } else {
      await api.patch(`/roles/${editing.value.id}`, body)
      message.success('已更新角色，相關使用者立即生效')
      // 改的是自己的角色：重新讀取自己的權限，選單跟著更新
      if (isOwnRole.value) await loadCurrentUser()
    }
    showForm.value = false
    await load()
  } catch (err) {
    if (err instanceof ApiError) fieldErrors.value = err.errors
    formError.value = errorMessage(err)
  } finally {
    saving.value = false
  }
}

// ---- 刪除 ----
/** @param {Role} role */
function confirmDelete (role) {
  dialog.warning({
    title: '刪除角色',
    content: `確定要刪除「${role.titleName}」嗎？`,
    positiveText: '刪除',
    negativeText: '取消',
    onPositiveClick: async () => {
      try {
        await api.del(`/roles/${role.id}`)
        message.success('已刪除')
        await load()
      } catch (err) {
        message.error(errorMessage(err))
        return false
      }
    }
  })
}

/** @param {Role} r */
const inUse = (r) => r.userCount + r.disabledCount > 0

/** @type {import('vue').ComputedRef<import('naive-ui').DataTableColumns<Role>>} */
const columns = computed(() => [
  {
    title: '角色', key: 'titleName', width: 180,
    render: (r) => h('div', null, [
      h('div', { class: 'role-name' }, [
        r.titleName,
        r.id === auth.user?.role ? h(NTag, { size: 'tiny', bordered: false, type: 'success', style: 'margin-left:6px' }, { default: () => '我的角色' }) : null
      ]),
      r.description ? h('div', { class: 'muted small' }, r.description) : null
    ])
  },
  { title: '資料範圍', key: 'dataScope', width: 220, render: (r) => h('span', { class: 'small' }, scopeLabel(r.dataScope)) },
  {
    title: '權限', key: 'permissions',
    render: (r) => r.permissions.length === 0
      ? h('span', { class: 'muted small' }, '（無）')
      : h(NSpace, { size: 4 }, { default: () => r.permissions.map(k => h(NTag, { size: 'small', bordered: false }, { default: () => permLabel(k).replace(/（.*）$/, '') })) })
  },
  {
    title: '帳號數', key: 'userCount', width: 90, align: 'center',
    render: (r) => h('span', null, [String(r.userCount), r.disabledCount > 0 ? h('span', { class: 'muted small' }, `（停用 ${r.disabledCount}）`) : null])
  },
  {
    title: '操作', key: 'actions', width: 150, align: 'right',
    render: (r) => {
      const del = h(NButton, {
        size: 'small', quaternary: true, type: 'error', attrType: 'button',
        disabled: inUse(r) || r.id === auth.user?.role,
        onClick: () => confirmDelete(r)
      }, { default: () => '刪除', icon: () => h(NIcon, null, { default: () => h(Trash) }) })
      return h(NSpace, { justify: 'end', size: 4 }, {
        default: () => [
          h(NButton, { size: 'small', quaternary: true, attrType: 'button', onClick: () => openEdit(r) }, { default: () => '修改', icon: () => h(NIcon, null, { default: () => h(Pencil) }) }),
          inUse(r) || r.id === auth.user?.role
            ? h(NTooltip, null, { trigger: () => h('span', null, [del]), default: () => (r.id === auth.user?.role ? '不可刪除自己所屬的角色' : '仍有帳號使用此角色，請先改派') })
            : del
        ]
      })
    }
  }
])
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1>角色管理</h1>
        <div class="sub">設定每個角色能看到的資料範圍與可以使用的功能；修改後該角色的使用者立即生效</div>
      </div>
      <n-button type="primary" attr-type="button" @click="openCreate">
        <template #icon><n-icon><plus /></n-icon></template>
        新增角色
      </n-button>
    </div>

    <n-card class="card-soft" :bordered="false" :content-style="{ padding: '8px 8px 16px' }">
      <n-data-table :columns="columns" :data="roles" :loading="loading" :bordered="false" :row-key="(r) => r.id" />
    </n-card>

    <n-modal v-model:show="showForm" :mask-closable="!saving">
      <n-card :title="editing === null ? '新增角色' : `修改角色：${editing.titleName}`" style="width: min(640px, 94vw)" :bordered="false" role="dialog" aria-modal="true">
        <form @submit.prevent="onSubmit">
          <n-form label-placement="top">
            <n-form-item label="角色名稱" required :feedback="fieldErrors.titleName" :validation-status="fieldErrors.titleName ? 'error' : undefined">
              <n-input v-model:value="form.titleName" :maxlength="50" placeholder="例如：專任心理師" />
            </n-form-item>
            <n-form-item label="說明" :feedback="fieldErrors.description" :validation-status="fieldErrors.description ? 'error' : undefined">
              <n-input v-model:value="form.description" :maxlength="200" placeholder="選填" />
            </n-form-item>
            <n-form-item label="資料範圍" required>
              <n-radio-group v-model:value="form.dataScope">
                <div class="scope-list">
                  <n-radio v-for="s in scopeMeta" :key="s.key" :value="s.key">{{ s.label }}</n-radio>
                </div>
              </n-radio-group>
            </n-form-item>
            <n-form-item label="權限">
              <n-checkbox-group v-model:value="form.permissions">
                <div class="perm-groups">
                  <div v-for="g in permissionGroups" :key="g.group" class="perm-group">
                    <div class="perm-group-title">{{ g.group }}</div>
                    <n-checkbox
                      v-for="p in g.items"
                      :key="p.key"
                      :value="p.key"
                      :label="p.label"
                      :disabled="isOwnRole && p.key === 'user.manage'"
                    />
                  </div>
                </div>
              </n-checkbox-group>
            </n-form-item>
          </n-form>
          <n-alert v-if="isOwnRole" type="info" :show-icon="false" class="err">這是你自己的角色，不能拿掉「使用者與角色管理」權限。</n-alert>
          <n-alert v-if="formError" type="error" :show-icon="false" class="err">{{ formError }}</n-alert>
          <n-space justify="end">
            <n-button attr-type="button" :disabled="saving" @click="showForm = false">取消</n-button>
            <n-button attr-type="submit" type="primary" :loading="saving" :disabled="saving">儲存</n-button>
          </n-space>
        </form>
      </n-card>
    </n-modal>
  </div>
</template>

<style scoped>
.err { margin-bottom: 16px; }
.role-name { font-weight: 600; color: var(--c-ink); }
.small { font-size: 12.5px; }
.scope-list { display: flex; flex-direction: column; gap: 6px; }
.perm-groups { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px 20px; width: 100%; }
.perm-group { display: flex; flex-direction: column; gap: 4px; }
.perm-group-title { font-size: 12.5px; color: var(--c-ink-muted); font-weight: 600; margin-bottom: 2px; }
</style>
