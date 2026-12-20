<script setup>
// @ts-check
import { ref, h, computed, onMounted } from 'vue'
import {
  NCard, NButton, NDataTable, NModal, NForm, NFormItem, NInput, NColorPicker, NSwitch, NSelect, NSpace, NTag, NIcon, NAlert,
  useMessage
} from 'naive-ui'
import { Plus, Pencil, Download, Search } from '@vicons/tabler'
import { api, errorMessage } from '../../api/client.js'
import { auth, ROLE } from '../../auth.js'
import { formatDateTime } from '../../utils/format.js'
import { exportXlsx } from '../../utils/excel.js'
import ColorSwatch from './ColorSwatch.vue'

/**
 * @typedef {object} User
 * @property {number} id
 * @property {string} account
 * @property {string} username
 * @property {string | null} color
 * @property {string | null} textColor
 * @property {number} userauthId
 * @property {boolean} isDisabled
 * @property {string} updatedAt
 * @property {{ id: number, titleName: string } | null} UserAuth
 */

/** @typedef {{ id: number, titleName: string }} Role */

const message = useMessage()

/** @type {import('vue').Ref<User[]>} */
const users = ref([])
/** @type {import('vue').Ref<Role[]>} */
const roles = ref([])
const loading = ref(false)
const keyword = ref('')
// 預設只顯示啟用中的帳號，可切換「顯示停用帳號」
const showDisabled = ref(false)

async function load () {
  loading.value = true
  try {
    const [u, r] = await Promise.all([api.get('/users'), api.get('/users/roles')])
    users.value = /** @type {User[]} */ (u.data)
    roles.value = /** @type {Role[]} */ (r.data)
  } catch (err) {
    message.error(errorMessage(err, '無法讀取使用者清單'))
  } finally {
    loading.value = false
  }
}
onMounted(load)

const roleOptions = computed(() => roles.value.map(r => ({ label: r.titleName, value: r.id })))

const filtered = computed(() => {
  const k = keyword.value.trim().toLowerCase()
  return users.value.filter(u =>
    (showDisabled.value || !u.isDisabled) &&
    (k === '' || u.account.toLowerCase().includes(k) || u.username.toLowerCase().includes(k))
  )
})

// ---- 新增／修改 ----
const showForm = ref(false)
/** @type {import('vue').Ref<User | null>} 修改中的使用者；null 表示新增 */
const editing = ref(null)
const form = ref({ account: '', username: '', password: '', color: '#5B8C7A', textColor: '#FFFFFF', userauthId: /** @type {number | null} */ (null), isDisabled: false })
const saving = ref(false)
const formError = ref('')

/** 修改的是自己：不可停用、不可改自己的角色（避免失去管理權限） */
const isSelf = computed(() => editing.value !== null && editing.value.id === auth.user?.id)

function openCreate () {
  editing.value = null
  form.value = { account: '', username: '', password: '', color: '#5B8C7A', textColor: '#FFFFFF', userauthId: ROLE.COUNSELOR, isDisabled: false }
  formError.value = ''
  showForm.value = true
}

/** @param {User} u */
function openEdit (u) {
  editing.value = u
  form.value = {
    account: u.account,
    username: u.username,
    password: '',
    color: u.color ?? '#5B8C7A',
    textColor: u.textColor ?? '#FFFFFF',
    userauthId: u.userauthId,
    isDisabled: u.isDisabled
  }
  formError.value = ''
  showForm.value = true
}

async function onSubmit () {
  if (saving.value) return
  formError.value = ''
  const f = form.value
  if (editing.value === null && f.account.trim() === '') { formError.value = '請輸入帳號'; return }
  if (f.username.trim() === '') { formError.value = '請輸入姓名'; return }
  if (f.userauthId === null) { formError.value = '請選擇角色'; return }
  if (f.password !== '' && f.password.length < 8) { formError.value = '密碼至少 8 個字元'; return }
  if (isSelf.value && (f.isDisabled || f.userauthId !== editing.value?.userauthId)) { formError.value = '不可停用自己或變更自己的角色'; return }

  saving.value = true
  const common = {
    username: f.username.trim(),
    color: f.color.toUpperCase().slice(0, 7),
    textColor: f.textColor.toUpperCase().slice(0, 7),
    userauthId: f.userauthId,
    isDisabled: f.isDisabled,
    ...(f.password !== '' ? { password: f.password } : {})
  }
  try {
    if (editing.value === null) {
      await api.post('/users', { account: f.account.trim(), ...common })
      message.success('已新增使用者')
    } else {
      await api.patch(`/users/${editing.value.id}`, common)
      message.success('已更新使用者')
    }
    showForm.value = false
    await load()
  } catch (err) {
    formError.value = errorMessage(err)
  } finally {
    saving.value = false
  }
}

// ---- 下載權限清單 ----
const exporting = ref(false)
async function onExport () {
  if (exporting.value) return
  exporting.value = true
  try {
    const rows = users.value.map(u => ({
      account: u.account,
      username: u.username,
      titleName: u.UserAuth?.titleName ?? '',
      status: u.isDisabled ? '停用' : '啟用',
      updatedAt: formatDateTime(u.updatedAt)
    }))
    await exportXlsx(rows, [
      { title: '帳號', key: 'account' },
      { title: '姓名', key: 'username' },
      { title: '角色', key: 'titleName', width: 14 },
      { title: '狀態', key: 'status', width: 8 },
      { title: '最後變更日期', key: 'updatedAt', width: 20 }
    ], '權限清單.xlsx', { resource: 'user' })
  } catch {
    message.error('下載失敗，請稍後再試。')
  } finally {
    exporting.value = false
  }
}

/** @type {import('naive-ui').DataTableColumns<User>} */
const columns = [
  { title: '#', key: 'no', width: 56, align: 'center', render: (_r, i) => h('span', { class: 'muted' }, String(i + 1)) },
  { title: '帳號', key: 'account', sorter: 'default' },
  {
    title: '姓名', key: 'username', sorter: 'default',
    render: (r) => r.id === auth.user?.id ? h('span', null, [r.username, h(NTag, { size: 'tiny', bordered: false, style: 'margin-left: 6px' }, { default: () => '我' })]) : r.username
  },
  { title: '行事曆顏色', key: 'color', width: 120, render: (r) => h(ColorSwatch, { color: r.color ?? '', textColor: r.textColor ?? '', label: r.username.slice(0, 4) }) },
  { title: '角色', key: 'userauthId', sorter: (a, b) => a.userauthId - b.userauthId, render: (r) => r.UserAuth?.titleName ?? '' },
  {
    title: '狀態', key: 'isDisabled', width: 90,
    render: (r) => h(NTag, { size: 'small', type: r.isDisabled ? 'default' : 'success', bordered: false }, { default: () => (r.isDisabled ? '停用' : '啟用') })
  },
  { title: '最後變更', key: 'updatedAt', width: 170, render: (r) => formatDateTime(r.updatedAt) },
  {
    title: '操作', key: 'actions', width: 100, align: 'right',
    render: (r) => h(NButton, { size: 'small', quaternary: true, attrType: 'button', onClick: () => openEdit(r) }, { default: () => '修改', icon: () => h(NIcon, null, { default: () => h(Pencil) }) })
  }
]

/** @param {User} r */
const rowClass = (r) => (r.isDisabled ? 'row-disabled' : '')
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1>使用者管理</h1>
        <div class="sub">變更角色、停用或重設密碼後，該使用者在所有裝置上的登入會立即失效</div>
      </div>
      <n-space>
        <n-button attr-type="button" :loading="exporting" :disabled="exporting || users.length === 0" @click="onExport">
          <template #icon><n-icon><download /></n-icon></template>
          下載權限清單
        </n-button>
        <n-button type="primary" attr-type="button" @click="openCreate">
          <template #icon><n-icon><plus /></n-icon></template>
          新增使用者
        </n-button>
      </n-space>
    </div>

    <n-card class="card-soft" :bordered="false" :content-style="{ padding: '8px 8px 16px' }">
      <div class="toolbar">
        <n-input v-model:value="keyword" placeholder="搜尋帳號或姓名" clearable style="max-width: 280px">
          <template #prefix><n-icon><search /></n-icon></template>
        </n-input>
        <label class="toggle"><n-switch v-model:value="showDisabled" size="small" /> 顯示停用帳號</label>
      </div>
      <n-data-table
        :columns="columns"
        :data="filtered"
        :loading="loading"
        :bordered="false"
        :row-key="(r) => r.id"
        :row-class-name="rowClass"
        :pagination="{ pageSize: 50 }"
        :scroll-x="900"
      />
    </n-card>

    <n-modal v-model:show="showForm" :mask-closable="!saving">
      <n-card :title="editing === null ? '新增使用者' : `修改使用者：${editing.account}`" style="width: min(500px, 94vw)" :bordered="false" role="dialog" aria-modal="true">
        <form @submit.prevent="onSubmit">
          <n-form label-placement="top">
            <n-form-item v-if="editing === null" label="帳號" required>
              <n-input v-model:value="form.account" :maxlength="20" placeholder="與學校帳號相同" :input-props="{ autocomplete: 'off' }" />
            </n-form-item>
            <n-form-item label="姓名" required>
              <n-input v-model:value="form.username" :maxlength="20" />
            </n-form-item>
            <n-form-item label="角色" required>
              <n-select v-model:value="form.userauthId" :options="roleOptions" :disabled="isSelf" />
            </n-form-item>
            <n-form-item :label="editing === null ? '本機密碼（選填）' : '重設本機密碼（留空表示不變更）'">
              <n-input
                v-model:value="form.password"
                type="password"
                show-password-on="click"
                placeholder="至少 8 個字元；使用學校帳號登入者可不設定"
                :input-props="{ autocomplete: 'new-password' }"
              />
            </n-form-item>
            <div class="colors">
              <n-form-item label="行事曆標籤顏色">
                <n-color-picker v-model:value="form.color" :modes="['hex']" :show-alpha="false" />
              </n-form-item>
              <n-form-item label="文字顏色">
                <n-color-picker v-model:value="form.textColor" :modes="['hex']" :show-alpha="false" :swatches="['#FFFFFF', '#2F3A36']" />
              </n-form-item>
            </div>
            <n-form-item label="停用帳號">
              <n-space align="center">
                <n-switch v-model:value="form.isDisabled" :disabled="isSelf" />
                <span v-if="isSelf" class="muted hint">不可停用自己或變更自己的角色</span>
              </n-space>
            </n-form-item>
          </n-form>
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
.toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; padding: 8px 8px 12px; }
.toggle { display: inline-flex; align-items: center; gap: 8px; font-size: 14px; color: var(--c-ink-soft); }
.colors { display: grid; grid-template-columns: 1fr 1fr; gap: 0 16px; }
.hint { font-size: 13px; }
.err { margin-bottom: 16px; }
:deep(.row-disabled td) { color: var(--c-ink-muted); }
</style>
