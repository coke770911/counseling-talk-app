<script setup>
// @ts-check
/**
 * 個案基本資料：/members/:uid（new 為新增）
 * - 「由教務處代入」：GET /members/:uid/school-profile，把校務資料填入表單（仍需按儲存）
 * - 開啟已建檔的資料時自動同步教務處的系所、年級、班級、聯絡方式、緊急聯絡人（POST .../sync-school-profile）
 * - 新增 POST /members；修改 PATCH /members/:uid；不提供刪除
 */
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter, onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import {
  NCard, NButton, NForm, NFormItem, NInput, NRadioGroup, NRadio, NIcon, NAlert, NSpin, NSpace,
  useMessage, useDialog
} from 'naive-ui'
import { DeviceFloppy, Download, ArrowLeft, FolderPlus } from '@vicons/tabler'
import { api, ApiError, errorMessage } from '../../api/client.js'
import { formatDateTime, formatDate } from '../../utils/format.js'
import CaseEditModal from '../cases/CaseEditModal.vue'
import { emptyMemberForm, memberToForm, ageOf } from './types.js'

/** @typedef {import('./types.js').Member} Member */
/** @typedef {import('./types.js').MemberForm} MemberForm */
/** @typedef {import('../cases/types.js').CaseRow} CaseRow */

const route = useRoute()
const router = useRouter()
const message = useMessage()
const dialog = useDialog()

const isNew = computed(() => route.params.uid === 'new')

const loading = ref(false)
const loadError = ref('')
const saving = ref(false)
const importing = ref(false)
const formError = ref('')
/** @type {import('vue').Ref<Record<string, string>>} */
const fieldErrors = ref({})

/** @type {import('vue').Ref<Member | null>} */
const current = ref(null)
/** @type {import('vue').Ref<MemberForm>} */
const form = ref(emptyMemberForm())
const snapshot = ref('')
const dirty = computed(() => snapshot.value !== '' && JSON.stringify(form.value) !== snapshot.value)
function markClean () { snapshot.value = JSON.stringify(form.value) }

const age = computed(() => ageOf(form.value.birthday))
const busy = computed(() => saving.value || importing.value)

/**
 * 讀取已建檔的基本資料，並依教務處最新資料更新系所、年級、班級、聯絡方式、緊急聯絡人。
 * 同步失敗（例如校務資料庫暫時無法連線）時改用一般讀取，不影響開啟。
 * @param {string} uid
 * @returns {Promise<Member>}
 */
async function loadWithSync (uid) {
  const path = `/members/${encodeURIComponent(uid)}`
  try {
    const { data } = await api.post(`${path}/sync-school-profile`)
    const r = /** @type {{ member: Member, synced: boolean, changed: string[] }} */ (data)
    if (r.changed.length > 0) message.info(`已依教務處資料更新：${r.changed.join('、')}`, { duration: 5000 })
    return r.member
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) throw err
    const { data } = await api.get(path)
    return /** @type {Member} */ (data)
  }
}

async function load () {
  loadError.value = ''
  formError.value = ''
  fieldErrors.value = {}
  current.value = null
  snapshot.value = ''
  if (isNew.value) {
    form.value = emptyMemberForm()
    markClean()
    return
  }
  const uid = String(route.params.uid ?? '')
  loading.value = true
  try {
    current.value = await loadWithSync(uid)
    form.value = memberToForm(current.value)
    markClean()
  } catch (err) {
    loadError.value = err instanceof ApiError && err.status === 404 ? '找不到此學號的基本資料。' : errorMessage(err, '無法讀取基本資料')
  } finally {
    loading.value = false
  }
}
watch(() => route.params.uid, () => { void load() }, { immediate: true })

/**
 * 校務資料的值轉成字串（可能是數字、日期或 null）
 * @param {unknown} v
 * @returns {string}
 */
function str (v) {
  if (v === null || v === undefined) return ''
  if (typeof v === 'string') return v.trim()
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  return ''
}

/** 由教務處（校務資料庫）代入基本資料 */
async function importFromSchool () {
  if (importing.value || saving.value) return
  const uid = form.value.uid.trim()
  fieldErrors.value = { ...fieldErrors.value, uid: '' }
  if (uid === '') {
    fieldErrors.value = { ...fieldErrors.value, uid: '請先輸入學號' }
    return
  }
  importing.value = true
  formError.value = ''
  try {
    const { data } = await api.get(`/members/${encodeURIComponent(uid)}/school-profile`)
    const d = /** @type {Record<string, unknown>} */ (data)
    const birthday = str(d.birthday)
    const f = form.value
    f.name = str(d.chi_name)
    f.birthday = birthday === '' ? '' : formatDate(birthday.replace(/\//g, '-'))
    f.sex = str(d.sex)
    f.cardId = str(d.id_no)
    f.dept = str(d.dept_name)
    f.grade = str(d.degree)
    f.class = str(d.class)
    f.mobile = str(d.mobile)
    f.tel = str(d.tel)
    f.email = str(d.mail)
    f.address = str(d.addr)
    f.regaddress = str(d.nom_addr)
    f.contactName = str(d.spvr_name)
    f.contactRelation = str(d.relatn_name)
    f.contactTel = str(d.spvr_tel)
    message.success('已代入教務處資料，確認後請按儲存')
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      fieldErrors.value = { ...fieldErrors.value, uid: '查無學生資料' }
    } else {
      formError.value = errorMessage(err, '無法取得教務處資料')
    }
  } finally {
    importing.value = false
  }
}

/** 送出的欄位（新增時含 uid） */
function payload () {
  const f = form.value
  return {
    name: f.name.trim(),
    cardId: f.cardId.trim(),
    birthday: f.birthday === '' ? null : f.birthday,
    sex: f.sex.trim(),
    marry: f.marry,
    dept: f.dept.trim(),
    grade: f.grade.trim(),
    class: f.class.trim(),
    mobile: f.mobile.trim(),
    tel: f.tel.trim(),
    email: f.email.trim(),
    isContact: f.isContact,
    address: f.address.trim(),
    regaddress: f.regaddress.trim(),
    contactName: f.contactName.trim(),
    contactRelation: f.contactRelation.trim(),
    contactTel: f.contactTel.trim(),
    contactPhone: f.contactPhone.trim()
  }
}

/** @returns {boolean} */
function validate () {
  /** @type {Record<string, string>} */
  const errs = {}
  if (isNew.value && form.value.uid.trim() === '') errs.uid = '請輸入學號'
  if (form.value.name.trim() === '') errs.name = '請輸入姓名（可用「由教務處代入」取得）'
  if (form.value.birthday !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(form.value.birthday)) errs.birthday = '日期格式為 YYYY-MM-DD'
  fieldErrors.value = errs
  return Object.keys(errs).length === 0
}

/** 送出（Enter 只由 form submit 觸發） */
async function onSubmit () {
  if (saving.value || importing.value) return
  formError.value = ''
  if (!validate()) return
  saving.value = true
  try {
    if (isNew.value) {
      const uid = form.value.uid.trim()
      const { data } = await api.post('/members', { uid, ...payload() })
      const m = /** @type {Member} */ (data)
      form.value = memberToForm(m)
      markClean()
      message.success('已建立基本資料')
      await router.replace(`/members/${encodeURIComponent(m.uid)}`)
      askCreateCase()
    } else if (current.value !== null) {
      const { data } = await api.patch(`/members/${encodeURIComponent(current.value.uid)}`, payload())
      current.value = /** @type {Member} */ (data)
      form.value = memberToForm(current.value)
      markClean()
      message.success('已更新基本資料')
    }
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) {
      fieldErrors.value = { uid: err.detail ?? '此學號已建立過基本資料' }
      formError.value = '此學號已建立過基本資料，請改用清單搜尋該學號後修改。'
    } else if (err instanceof ApiError && err.status === 422 && Object.keys(err.errors).length > 0) {
      fieldErrors.value = { ...err.errors }
      formError.value = '資料驗證失敗，請檢查標示的欄位。'
    } else {
      formError.value = errorMessage(err)
    }
  } finally {
    saving.value = false
  }
}

// ---- 建檔後詢問是否開案（舊版是詢問後轉到清單） ----
const showCase = ref(false)
function askCreateCase () {
  dialog.info({
    title: '建立個案',
    content: '基本資料已建檔，是否接著建立個案紀錄（開案）？',
    positiveText: '建立個案',
    negativeText: '稍後再說',
    onPositiveClick: () => { showCase.value = true }
  })
}
/** @param {CaseRow} row */
function onCaseSaved (row) {
  void router.push({ path: '/cases', query: { open: String(row.id) } })
}

// ---- 離開頁面前確認 ----
/** @returns {Promise<boolean>} */
function confirmLeave () {
  return new Promise((resolve) => {
    let done = false
    /** @param {boolean} v */
    const finish = (v) => { if (!done) { done = true; resolve(v) } }
    dialog.warning({
      title: '尚未儲存',
      content: '基本資料有尚未儲存的修改，確定要離開嗎？',
      positiveText: '離開',
      negativeText: '留在此頁',
      onPositiveClick: () => finish(true),
      onNegativeClick: () => finish(false),
      onClose: () => finish(false),
      onMaskClick: () => finish(false),
      onAfterLeave: () => finish(false)
    })
  })
}
onBeforeRouteLeave(async () => (!dirty.value || saving.value ? true : confirmLeave()))
onBeforeRouteUpdate(async () => (!dirty.value || saving.value ? true : confirmLeave()))

/** @param {BeforeUnloadEvent} e */
function onBeforeUnload (e) {
  if (dirty.value) e.preventDefault()
}
onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))

/**
 * @param {string} key
 * @returns {'error' | undefined}
 */
const status = (key) => (fieldErrors.value[key] ? 'error' : undefined)
</script>

<template>
  <div class="page member-page">
    <div class="page-head">
      <div>
        <h1>{{ isNew ? '新增基本資料' : '基本資料' }}</h1>
        <div class="sub">{{ isNew ? '輸入學號後可由教務處代入資料，確認無誤再儲存' : `${form.uid} ${form.name}` }}</div>
      </div>
      <n-space>
        <n-button attr-type="button" quaternary @click="router.push('/members')">
          <template #icon><n-icon><arrow-left /></n-icon></template>
          返回清單
        </n-button>
        <n-button v-if="!isNew && current" attr-type="button" secondary @click="showCase = true">
          <template #icon><n-icon><folder-plus /></n-icon></template>
          建立個案
        </n-button>
      </n-space>
    </div>

    <n-spin :show="loading">
      <n-alert v-if="loadError" type="error" :show-icon="false">{{ loadError }}</n-alert>

      <n-card v-else class="card-soft" :bordered="false">
        <n-alert v-if="formError" type="error" :show-icon="false" style="margin-bottom: 16px" aria-live="assertive">{{ formError }}</n-alert>

        <n-form label-placement="top" :disabled="busy" @submit.prevent="onSubmit">
          <h3 class="section">學生資料</h3>
          <div class="grid">
            <n-form-item label="學號" required class="span2" :feedback="fieldErrors.uid" :validation-status="status('uid')">
              <div class="uid-row">
                <n-input v-model:value="form.uid" :maxlength="50" :readonly="!isNew" placeholder="輸入學號" />
                <n-button attr-type="button" :loading="importing" :disabled="busy" @click="importFromSchool">
                  <template #icon><n-icon><download /></n-icon></template>
                  由教務處代入
                </n-button>
              </div>
            </n-form-item>
            <n-form-item label="姓名" required :feedback="fieldErrors.name" :validation-status="status('name')">
              <n-input v-model:value="form.name" :maxlength="50" />
            </n-form-item>
            <n-form-item label="身分證字號" :feedback="fieldErrors.cardId" :validation-status="status('cardId')">
              <n-input v-model:value="form.cardId" :maxlength="20" />
            </n-form-item>

            <n-form-item label="出生年月日" :feedback="fieldErrors.birthday" :validation-status="status('birthday')">
              <n-input v-model:value="form.birthday" :maxlength="10" placeholder="YYYY-MM-DD" />
            </n-form-item>
            <n-form-item label="年齡">
              <n-input :value="age === null ? '' : String(age)" readonly placeholder="依生日計算" />
            </n-form-item>
            <n-form-item label="性別" :feedback="fieldErrors.sex" :validation-status="status('sex')">
              <n-input v-model:value="form.sex" :maxlength="10" />
            </n-form-item>
            <n-form-item label="婚姻狀況">
              <n-radio-group v-model:value="form.marry">
                <n-radio :value="false">未婚</n-radio>
                <n-radio :value="true">已婚</n-radio>
              </n-radio-group>
            </n-form-item>

            <n-form-item label="系所" class="span2" :feedback="fieldErrors.dept" :validation-status="status('dept')">
              <n-input v-model:value="form.dept" :maxlength="100" />
            </n-form-item>
            <n-form-item label="年級" :feedback="fieldErrors.grade" :validation-status="status('grade')">
              <n-input v-model:value="form.grade" :maxlength="20" />
            </n-form-item>
            <n-form-item label="班級" :feedback="fieldErrors.class" :validation-status="status('class')">
              <n-input v-model:value="form.class" :maxlength="20" />
            </n-form-item>
          </div>

          <h3 class="section">聯絡方式</h3>
          <div class="grid">
            <n-form-item label="行動電話" :feedback="fieldErrors.mobile" :validation-status="status('mobile')">
              <n-input v-model:value="form.mobile" :maxlength="30" />
            </n-form-item>
            <n-form-item label="市內電話" :feedback="fieldErrors.tel" :validation-status="status('tel')">
              <n-input v-model:value="form.tel" :maxlength="30" />
            </n-form-item>
            <n-form-item label="E-Mail" :feedback="fieldErrors.email" :validation-status="status('email')">
              <n-input v-model:value="form.email" :maxlength="100" />
            </n-form-item>
            <n-form-item label="聯絡時可表明輔導中心">
              <n-radio-group v-model:value="form.isContact">
                <n-radio :value="true">是</n-radio>
                <n-radio :value="false">否</n-radio>
              </n-radio-group>
            </n-form-item>
            <n-form-item label="住宿地址" class="span2" :feedback="fieldErrors.address" :validation-status="status('address')">
              <n-input v-model:value="form.address" :maxlength="255" />
            </n-form-item>
            <n-form-item label="戶籍地址" class="span2" :feedback="fieldErrors.regaddress" :validation-status="status('regaddress')">
              <n-input v-model:value="form.regaddress" :maxlength="255" />
            </n-form-item>
          </div>

          <h3 class="section">緊急聯絡人</h3>
          <div class="grid">
            <n-form-item label="姓名" :feedback="fieldErrors.contactName" :validation-status="status('contactName')">
              <n-input v-model:value="form.contactName" :maxlength="50" />
            </n-form-item>
            <n-form-item label="關係" :feedback="fieldErrors.contactRelation" :validation-status="status('contactRelation')">
              <n-input v-model:value="form.contactRelation" :maxlength="20" />
            </n-form-item>
            <n-form-item label="電話" :feedback="fieldErrors.contactTel" :validation-status="status('contactTel')">
              <n-input v-model:value="form.contactTel" :maxlength="30" />
            </n-form-item>
            <n-form-item label="手機" :feedback="fieldErrors.contactPhone" :validation-status="status('contactPhone')">
              <n-input v-model:value="form.contactPhone" :maxlength="30" />
            </n-form-item>
          </div>

          <div class="actions">
            <span v-if="current" class="muted meta">
              建檔人：{{ current.refCreator?.username ?? current.creator ?? '' }} ·
              修改人：{{ current.refEditor?.username ?? current.editor ?? '' }} ·
              最後更新：{{ formatDateTime(current.updatedAt) }}
            </span>
            <span v-else />
            <n-button attr-type="submit" type="primary" :loading="saving" :disabled="busy || (!isNew && !dirty)">
              <template #icon><n-icon><device-floppy /></n-icon></template>
              {{ isNew ? '基本資料建檔' : '儲存修改' }}
            </n-button>
          </div>
        </n-form>
      </n-card>
    </n-spin>

    <case-edit-modal v-model:show="showCase" :case-id="null" :initial-member-uid="form.uid" @saved="onCaseSaved" />
  </div>
</template>

<style scoped>
.member-page { max-width: 1080px; }
.section {
  font-size: 15px;
  margin: 4px 0 12px;
  color: var(--c-ink-soft);
}
.grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0 16px;
}
.span2 { grid-column: span 2; }
.uid-row {
  display: flex;
  gap: 8px;
  width: 100%;
}
.actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 8px;
}
.meta { font-size: 13px; }
@media (max-width: 900px) {
  .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
