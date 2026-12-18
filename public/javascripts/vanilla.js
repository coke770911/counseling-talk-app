/* global axios, Swal */

/* ===================== API 共用工具 ===================== */

// 所有 axios 請求都標記為 XHR（伺服器據此判斷、也是寫入類 API 的 CSRF 防護）
axios.defaults.headers.common['X-Requested-With'] = 'XMLHttpRequest'

/**
 * 呼叫 /api/v1 的 axios 實例。
 * 401 代表登入已失效（伺服器會自動用 refresh token 續期，仍 401 才是真的失效）→ 導回登入頁。
 */
const api = axios.create({ baseURL: '/api/v1', headers: { 'X-Requested-With': 'XMLHttpRequest' } })
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401 && !(error.config && error.config.skipAuthRedirect)) {
      location.href = '/'
    }
    return Promise.reject(error)
  }
)

/**
 * 從 API 錯誤（problem+json）取出給使用者看的訊息
 * @param {{ response?: { data?: { errors?: Record<string, string>, detail?: string, title?: string } }, config?: object }} error
 * @param {string} [fallback]
 * @returns {string}
 */
function apiErrorMessage (error, fallback = '發生錯誤，請稍後再試。') {
  const d = error && error.response && error.response.data
  if (d && typeof d === 'object') {
    if (d.errors && typeof d.errors === 'object') return Object.values(d.errors).join('\n')
    if (typeof d.detail === 'string' && d.detail !== '') return d.detail
    if (typeof d.title === 'string' && d.title !== '') return d.title
  }
  return fallback
}

/**
 * 表單轉成 JSON 物件：
 * - 同名多值（或名稱以 [] 結尾）→ 陣列
 * - 單一 checkbox → true / false（未勾選也會送 false）
 * @param {HTMLFormElement} form
 * @returns {Record<string, unknown>}
 */
function formToObject (form) {
  const fd = new FormData(form)
  /** @type {Record<string, unknown>} */
  const obj = {}
  for (const key of new Set(fd.keys())) {
    const all = fd.getAll(key)
    const name = key.replace(/\[\]$/, '')
    obj[name] = key.endsWith('[]') || all.length > 1 ? all : all[0]
  }
  /** @type {Record<string, number>} */
  const checkboxCount = {}
  form.querySelectorAll('input[type=checkbox][name]').forEach((el) => {
    const n = /** @type {HTMLInputElement} */ (el).name
    checkboxCount[n] = (checkboxCount[n] || 0) + 1
  })
  form.querySelectorAll('input[type=checkbox][name]').forEach((el) => {
    const input = /** @type {HTMLInputElement} */ (el)
    if (checkboxCount[input.name] === 1 && !input.name.endsWith('[]')) obj[input.name] = input.checked
  })
  return obj
}

/**
 * 給 Tabulator 的 API 載入設定：自動取出 { data } 並處理錯誤
 * @param {string} url /api/v1 之後的路徑，例如 '/rooms'
 * @param {Record<string, unknown>} [params]
 */
function tabulatorApi (url, params) {
  return {
    ajaxURL: '/api/v1' + url,
    ajaxParams: params || {},
    ajaxConfig: { method: 'GET', headers: { 'X-Requested-With': 'XMLHttpRequest' } },
    ajaxResponse: (/** @type {string} */ _url, /** @type {unknown} */ _params, /** @type {{ data: unknown }} */ response) => response.data,
    ajaxContentType: 'json'
  }
}

// loading mask bootstrap 5
const mask = function (context = document) {
  const elements = Array.from(context.getElementsByTagName('body'))
  const maskElement = '<div class="spinner-border" role="status" style="width: 3rem; height: 3rem;color:#ffffff;"><span class="visually-hidden">Loading...</span></div><strong style="color:#ffffff;">Loading...</strong>'
  const maskDiv = document.createElement('div')
  maskDiv.style.cssText = 'position: absolute;height: 100%;width: 100%;background-color: #000;bottom: 0;left: 0;right: 0;top: 0;z-index: 9999;opacity: 0.4;'
  maskDiv.className = 'loadmask d-flex justify-content-center align-items-center'
  maskDiv.innerHTML = maskElement
  return {
    elements,
    show () {
      this.elements.forEach(element => {
        element.prepend(maskDiv)
      })
      return this
    },
    hide () {
      this.elements.forEach(element => {
        Array.from(element.getElementsByClassName('loadmask')).forEach(el => {
          el.remove()
        })
      })
      return this
    }
  }
}()


/** remote tpl load */
const LoadHtmlTemplet = (url,formdata = new FormData,context = document) => {
  const Elements = Array.from(context.getElementsByTagName('body'))
  const LoadHTML = document.createElement("div")
  return {}
  /*
  axios.post('/calendar/detailed',data).then(res => {
    let LoadHTML = document.createElement("div")
    LoadHTML.innerHTML = res.data
    Array.from(LoadHTML.querySelectorAll('script')).forEach(element => {
      let $script = document.createElement('script');
      $script.text = element.text
      LoadHTML.appendChild($script)
    })
    document.querySelector('body').prepend(LoadHTML)
  }).catch((error) => { 
    console.dir(error)
    Swal.fire(error.response.data.msg)
  }).finally(() =>{
    mask.hide()
    calendar.unselect()
  })*/
}

/** */
document.addEventListener('DOMContentLoaded', () => {
  document.querySelector('#pwdchange').addEventListener('click', (event) => {
    mask.show()
    axios.get('/users/pwd').then((res) => {
      let LoadHTML = document.createElement("div")
      LoadHTML.innerHTML = res.data
      Array.from(LoadHTML.getElementsByTagName('script')).forEach(element => {
        let $script = document.createElement('script');
        $script.text = element.text
        LoadHTML.appendChild($script)
      })
      document.getElementsByTagName("body")[0].prepend(LoadHTML)
    }).catch((error) => { 
      Swal.fire('樣板發生錯誤。')
    }).finally(() =>{ mask.hide() })
  })

  const logoutBtn = document.querySelector('#logoutBtn')
  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      api.post('/auth/logout').finally(() => { location.href = '/' })
    })
  }

  document.querySelector('#styleset').addEventListener('click', (event) => {
    mask.show()
    axios.get('/users/style').then((res) => {
      let LoadHTML = document.createElement("div")
      LoadHTML.innerHTML = res.data
      Array.from(LoadHTML.getElementsByTagName('script')).forEach(element => {
        let $script = document.createElement('script');
        $script.text = element.text
        LoadHTML.appendChild($script)
      })
      document.getElementsByTagName("body")[0].prepend(LoadHTML)
    }).catch((error) => { 
      Swal.fire('樣板發生錯誤。')
    }).finally(() =>{ mask.hide() })
  })
  


})