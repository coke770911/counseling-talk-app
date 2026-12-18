<script setup>
// @ts-check
/**
 * 個案新增／修改／唯讀檢視 modal
 * - caseId 為 null：新增（輸入學號後查詢基本資料）
 * - readonly：沒有修改權（例如心理師從通知開啟）時只顯示資料
 */
import { ref, computed, watch } from 'vue'
import {
  NModal, NCard, NForm, NFormItem, NInput, NSelect, NButton, NSpace, NAlert, NDescriptions, NDescriptionsItem, NSpin, NTag, useMessage
} from 'naive-ui'
import { api, ApiError, errorMessage } from '../../api/client.js'
import { lookups, toOptions } from '../../composables/lookups.js'
import { auth } from '../../auth.js'

/** @typedef {import('./types.js').CaseRow} CaseRow */
/** @typedef {import('./types.js').MemberBrief} MemberBrief */

const props = defineProps({
  /** 要修改的個案 id；null 表示新增 */
  caseId: { type: /** @type {import('vue').PropType<number | null>} */ (Number), default: null },
  readonly: { type: Boolean, default: false },
  /** 新增時預填的學號（會自動查詢基本資料） */
  initialMemberUid: { type: String, default: '' }
})
const emit = defineEmits({
  /** @param {CaseRow} _row */
  saved: (_row) => true
})
const show = defineModel('show', { type: Boolean, default: false })
const message = useMessage()

const loading = ref(false)
const saving = ref(false)
const error = ref('')
/** @type {import('vue').Ref<Record<string, string>>} */
const fieldErrors = ref({})

/** @type {import('vue').Ref<CaseRow | null>} */
const current = ref(null)
/** @type {import('vue').Ref<MemberBrief | null>} */
const member = ref(null)
const memberUid = ref('')
const searching = ref(false)

/** @type {import('vue').Ref<number | null>} */
const memberIdentity = ref(null)
/** @type {import('vue').Ref<number | null>} */
const memberSource = ref(null)
/** @type {import('vue').Ref<string | null>} */
const caseManage = ref(null)
/** 空字串＝不指定心理師 */
const caseAssign = ref('')

/** @type {import('vue').Ref<{ label: string, value: number }[]>} */
const identityOptions = ref([])
/** @type {import('vue').Ref<{ label: string, value: number }[]>} */
const sourceOptions = ref([])
/** @type {import('vue').Ref<{ label: string, value: string }[]>} */
const staffOptions = ref([])

const isNew = computed(() => props.caseId === null)
const title = computed(() => props.readonly ? '個案資料' : isNew.value ? '新增個案' : '修改個案')
const assignOptions = computed(() => [{ label: '不指定', value: '' }, ...staffOptions.value])

function reset () {
  error.value = ''
  fieldErrors.value = {}
  current.value = null
  member.value = null
  memberUid.value = ''
  memberIdentity.value = null
  memberSource.value = null
  caseManage.value = null
  caseAssign.value = ''
}

async function loadOptions () {
  const [identities, sources, staff] = await Promise.all([lookups.identities(), lookups.sources(), lookups.staff()])
  identityOptions.value = toOptions(identities)
  sourceOptions.value = toOptions(sources)
  staffOptions.value = staff.map(s => ({ label: `${s.username}${s.UserAuth ? ` ${s.UserAuth.titleName}` : ''}`, value: s.account }))
}

watch(show, async (v) => {
  if (!v) return
  reset()
  loading.value = true
  try {
    await loadOptions()
    if (props.caseId === null) {
      memberIdentity.value = identityOptions.value[0]?.value ?? null
      memberSource.value = sourceOptions.value[0]?.value ?? null
      // 個管員預設為自己（若在人員清單中）
      const me = auth.user?.account ?? null
      caseManage.value = staffOptions.value.some(o => o.value === me) ? me : null
      if (props.initialMemberUid !== '') {
        memberUid.value = props.initialMemberUid
        loading.value = false
        await searchMember()
      }
    } else {
      const { data } = await api.get(`/cases/${props.caseId}`)
      const row = /** @type {CaseRow} */ (data)
      current.value = row
      memberIdentity.value = row.memberIdentity
      memberSource.value = row.memberSource
      caseManage.value = row.caseManage
      caseAssign.value = row.caseAssign ?? ''
    }
  } catch (err) {
    error.value = errorMessage(err, '無法讀取個案資料')
  } finally {
    loading.value = false
  }
})

/** 依學號查詢基本資料（新增時） */
async function searchMember () {
  if (searching.value) return
  const uid = memberUid.value.trim()
  member.value = null
  fieldErrors.value = { ...fieldErrors.value, memberUid: '' }
  if (uid === '') { fieldErrors.value.memberUid = '請輸入學號'; return }
  searching.value = true
  try {
    const { data } = await api.get(`/members/${encodeURIComponent(uid)}`)
    member.value = /** @type {MemberBrief} */ (data)
  } catch (err) {
    fieldErrors.value.memberUid = err instanceof ApiError && err.status === 404
      ? '查無此學號的基本資料，請先到「基本資料」建檔'
      : errorMessage(err)
  } finally {
    searching.value = false
  }
}

async function onSubmit () {
  if (saving.value || props.readonly) return
  error.value = ''
  fieldErrors.value = {}
  if (memberIdentity.value === null || memberSource.value === null) {
    error.value = '請選擇個案身份與個案來源'
    return
  }
  saving.value = true
  try {
    /** @type {CaseRow} */
    let row
    if (isNew.value) {
      const uid = memberUid.value.trim()
      if (uid === '') { fieldErrors.value = { memberUid: '請輸入學號' }; return }
      const { data } = await api.post('/cases', {
        memberUid: uid,
        memberIdentity: memberIdentity.value,
        memberSource: memberSource.value,
        caseManage: caseManage.value,
        caseAssign: caseAssign.value
      })
      row = /** @type {CaseRow} */ (data)
      message.success('已建立個案')
    } else {
      const { data } = await api.patch(`/cases/${props.caseId}`, {
        memberIdentity: memberIdentity.value,
        memberSource: memberSource.value,
        caseManage: caseManage.value,
        caseAssign: caseAssign.value
      })
      row = /** @type {CaseRow} */ (data)
      message.success('已更新個案')
    }
    emit('saved', row)
    show.value = false
  } catch (err) {
    if (err instanceof ApiError && Object.keys(err.errors).length > 0) fieldErrors.value = err.errors
    error.value = errorMessage(err)
  } finally {
    saving.value = false
  }
}

/** @param {number | null} id @param {{ label: string, value: number }[]} opts */
const labelOf = (id, opts) => opts.find(o => o.value === id)?.label ?? '—'
/** @param {string | null} account */
const staffName = (account) => account ? (staffOptions.value.find(o => o.value === account)?.label ?? account) : '不指定'
</script>

<template>
  <n-modal v-model:show="show" :mask-closable="!saving">
    <n-card :title="title" style="width: min(560px, 94vw)" :bordered="false" role="dialog" aria-modal="true">
      <n-spin :show="loading">
        <form novalidate @submit.prevent="onSubmit">
          <!-- 學生資料 -->
          <template v-if="isNew">
            <n-form-item label="學號" :feedback="fieldErrors.memberUid" :validation-status="fieldErrors.memberUid ? 'error' : undefined">
              <div class="uid-row">
                <n-input v-model:value="memberUid" placeholder="輸入學號" :maxlength="20" :disabled="saving" />
                <n-button attr-type="button" :loading="searching" :disabled="searching || saving" @click="searchMember">查詢</n-button>
              </div>
            </n-form-item>
            <div v-if="member" class="member-card">
              <strong>{{ member.name }}</strong>
              <span class="muted">{{ member.sex ?? '' }}・{{ [member.dept, member.grade, member.class].filter(Boolean).join(' ') }}</span>
            </div>
          </template>
          <n-descriptions v-else-if="current" :column="2" label-placement="left" size="small" class="desc" bordered>
            <n-descriptions-item label="學號">{{ current.memberUid }}</n-descriptions-item>
            <n-descriptions-item label="姓名">{{ current.memberName }}</n-descriptions-item>
            <n-descriptions-item label="性別">{{ current.memberSex }}</n-descriptions-item>
            <n-descriptions-item label="狀態">
              <n-tag size="small" :type="current.isClose ? 'default' : 'success'" :bordered="false">{{ current.isClose ? '已結案' : '未結案' }}</n-tag>
            </n-descriptions-item>
            <n-descriptions-item label="系所年級" :span="2">{{ current.memberDeptFull ?? [current.memberDept, current.memberGrade, current.memberClass].filter(Boolean).join(' ') }}</n-descriptions-item>
          </n-descriptions>

          <!-- 派案資料 -->
          <n-descriptions v-if="readonly && current" :column="1" label-placement="left" size="small" bordered>
            <n-descriptions-item label="個案身份">{{ current.refIdentity?.content ?? labelOf(current.memberIdentity, identityOptions) }}</n-descriptions-item>
            <n-descriptions-item label="個案來源">{{ current.refSource?.content ?? labelOf(current.memberSource, sourceOptions) }}</n-descriptions-item>
            <n-descriptions-item label="個管員">{{ current.refcaseManage?.username ?? staffName(current.caseManage) }}</n-descriptions-item>
            <n-descriptions-item label="心理師">{{ current.refcaseAssign?.username ?? staffName(current.caseAssign) }}</n-descriptions-item>
          </n-descriptions>
          <n-form v-else label-placement="top" :disabled="saving">
            <div class="grid">
              <n-form-item label="個案身份" :feedback="fieldErrors.memberIdentity" :validation-status="fieldErrors.memberIdentity ? 'error' : undefined">
                <n-select v-model:value="memberIdentity" :options="identityOptions" placeholder="請選擇" />
              </n-form-item>
              <n-form-item label="個案來源" :feedback="fieldErrors.memberSource" :validation-status="fieldErrors.memberSource ? 'error' : undefined">
                <n-select v-model:value="memberSource" :options="sourceOptions" placeholder="請選擇" />
              </n-form-item>
              <n-form-item label="個管員" :feedback="fieldErrors.caseManage" :validation-status="fieldErrors.caseManage ? 'error' : undefined">
                <n-select v-model:value="caseManage" :options="staffOptions" filterable clearable placeholder="請選擇" />
              </n-form-item>
              <n-form-item label="心理師" :feedback="fieldErrors.caseAssign" :validation-status="fieldErrors.caseAssign ? 'error' : undefined">
                <n-select v-model:value="caseAssign" :options="assignOptions" filterable placeholder="不指定" />
              </n-form-item>
            </div>
          </n-form>

          <n-alert v-if="error" type="error" :show-icon="false" class="err">{{ error }}</n-alert>

          <n-space justify="end" class="actions">
            <n-button attr-type="button" :disabled="saving" @click="show = false">{{ readonly ? '關閉' : '取消' }}</n-button>
            <n-button v-if="!readonly" attr-type="submit" type="primary" :loading="saving" :disabled="saving || loading">
              {{ isNew ? '建立個案' : '儲存修改' }}
            </n-button>
          </n-space>
        </form>
      </n-spin>
    </n-card>
  </n-modal>
</template>

<style scoped>
.uid-row { display: flex; gap: 8px; width: 100%; }
.member-card {
  display: flex; flex-direction: column; gap: 2px;
  background: var(--c-sage-soft); border-radius: 10px; padding: 10px 14px; margin: -8px 0 16px;
}
.desc { margin-bottom: 16px; }
.grid { display: grid; grid-template-columns: 1fr 1fr; column-gap: 16px; }
.err { margin: 4px 0 12px; }
.actions { margin-top: 12px; }
@media (max-width: 560px) { .grid { grid-template-columns: 1fr; } }
</style>
