// @ts-check
/**
 * 以 D3.js 繪製橫條圖，並可匯出 PNG／SVG。
 * 樣式一律寫在 SVG 屬性上（不靠頁面 CSS），匯出的檔案才會和畫面一致。
 */
import { select } from 'd3-selection'
import { scaleBand, scaleLinear } from 'd3-scale'
import { palette } from '../theme.js'

/** @typedef {{ name: string, value: number }} BarItem */

/**
 * @typedef {object} BarChartOptions
 * @property {number} width 圖寬（px）
 * @property {string} title 標題
 * @property {string} subtitle 副標題（計算方式、期間）
 * @property {string} [note] 圖下方說明
 * @property {(item: BarItem | null, event?: Event) => void} [onHover] 滑過或聚焦長條時呼叫，離開時傳 null
 */

const FONT = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif'
const ROW_HEIGHT = 32
const BAR_HEIGHT = 20
const PADDING = 20
const LABEL_SIZE = 14
const LINE_HEIGHT = 18

const measureCtx = document.createElement('canvas').getContext('2d')

/**
 * 文字寬度（px）
 * @param {string} text
 * @returns {number}
 */
function textWidth (text) {
  if (measureCtx === null) return text.length * LABEL_SIZE
  measureCtx.font = `${LABEL_SIZE}px ${FONT}`
  return measureCtx.measureText(text).width
}

/**
 * 超過寬度時截短並加上「…」
 * @param {string} text
 * @param {number} max
 * @returns {string}
 */
function fitText (text, max) {
  if (textWidth(text) <= max) return text
  let s = text
  while (s.length > 1 && textWidth(`${s}…`) > max) s = s.slice(0, -1)
  return `${s}…`
}

/**
 * 依寬度換行（中文逐字、英數字與日期整段不拆開）
 * @param {string} text
 * @param {number} max
 * @returns {string[]}
 */
function wrapText (text, max) {
  /** @type {string[]} */
  const lines = ['']
  for (const token of text.match(/[\w.-]+|[^\w.-]/g) ?? []) {
    const last = lines.length - 1
    if (lines[last] !== '' && textWidth(lines[last] + token) > max) lines.push(token.trimStart())
    else lines[last] += token
  }
  return lines
}

/**
 * 右側圓角、左側貼齊基準線的長條路徑
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @returns {string}
 */
function barPath (x, y, w, h) {
  const r = Math.min(4, w)
  return `M${x},${y}h${w - r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 ${-r},${r}h${r - w}z`
}

/**
 * 繪製橫條圖（重複呼叫會重畫）
 * @param {SVGSVGElement} el
 * @param {BarItem[]} items 依顯示順序由上到下
 * @param {BarChartOptions} opts
 */
export function drawBarChart (el, items, opts) {
  const { width, onHover } = opts
  const labelWidth = Math.min(Math.max(...items.map(d => textWidth(d.name)), 0), width * 0.4)
  const valueWidth = Math.max(...items.map(d => textWidth(d.value.toLocaleString())), 0)
  const left = PADDING + labelWidth + 12
  const right = width - PADDING - valueWidth - 8
  const subtitle = wrapText(opts.subtitle, width - PADDING * 2)
  const note = opts.note ? wrapText(opts.note, width - PADDING * 2) : []
  const top = PADDING + 38 + subtitle.length * LINE_HEIGHT
  const bottom = top + items.length * ROW_HEIGHT
  const height = bottom + PADDING + (note.length > 0 ? 6 + note.length * LINE_HEIGHT : 0)

  const x = scaleLinear().domain([0, Math.max(...items.map(d => d.value), 1)]).range([0, Math.max(right - left, 10)])
  const y = scaleBand().domain(items.map(d => d.name)).range([top, bottom])
  /** @param {BarItem} d */
  const mid = (d) => (y(d.name) ?? top) + ROW_HEIGHT / 2

  const svg = select(el)
  svg.selectAll('*').remove()
  svg.attr('xmlns', 'http://www.w3.org/2000/svg')
    .attr('width', width).attr('height', height).attr('viewBox', `0 0 ${width} ${height}`)
    .attr('font-family', FONT).attr('role', 'group').attr('aria-label', `${opts.title}，${opts.subtitle}`)
  svg.append('rect').attr('width', width).attr('height', height).attr('fill', palette.surface)
  svg.append('text').attr('x', PADDING).attr('y', PADDING + 14).attr('font-size', 17).attr('font-weight', 600).attr('fill', palette.ink).text(opts.title)
  subtitle.forEach((line, i) => {
    svg.append('text').attr('x', PADDING).attr('y', PADDING + 36 + i * LINE_HEIGHT).attr('font-size', 13).attr('fill', palette.inkSoft).text(line)
  })

  const row = svg.append('g').selectAll('g').data(items).join('g')
  // 整列都是感應範圍，數值很小的長條也容易指到
  row.append('rect').attr('x', PADDING).attr('y', d => mid(d) - ROW_HEIGHT / 2).attr('width', width - PADDING * 2).attr('height', ROW_HEIGHT).attr('fill', 'transparent')
  row.append('text').attr('x', left - 12).attr('y', mid).attr('dy', '0.35em').attr('text-anchor', 'end')
    .attr('font-size', LABEL_SIZE).attr('fill', palette.ink).text(d => fitText(d.name, labelWidth))
  const bar = row.append('path').attr('fill', palette.sage)
    .attr('d', d => (d.value > 0 ? barPath(left, mid(d) - BAR_HEIGHT / 2, Math.max(x(d.value), 2), BAR_HEIGHT) : ''))
  row.append('text').attr('x', d => left + x(d.value) + 8).attr('y', mid).attr('dy', '0.35em')
    .attr('font-size', LABEL_SIZE).attr('fill', palette.inkSoft).text(d => d.value.toLocaleString())
  svg.append('line').attr('x1', left).attr('x2', left).attr('y1', top).attr('y2', bottom).attr('stroke', palette.line)
  note.forEach((line, i) => {
    svg.append('text').attr('x', PADDING).attr('y', bottom + PADDING + 8 + i * LINE_HEIGHT).attr('font-size', 12).attr('fill', palette.inkSoft).text(line)
  })

  if (onHover !== undefined) {
    /** @param {BarItem | null} active */
    const highlight = (active) => { bar.attr('fill', d => (active === d ? palette.sagePressed : palette.sage)) }
    row.attr('tabindex', 0).attr('role', 'img').attr('aria-label', d => `${d.name}：${d.value.toLocaleString()}`)
      .style('outline', 'none')
      .on('pointerenter pointermove focus', (event, d) => { highlight(d); onHover(d, event) })
      .on('pointerleave blur', () => { highlight(null); onHover(null) })
  }
}

/**
 * 下載檔案
 * @param {Blob} blob
 * @param {string} fileName
 */
function download (blob, fileName) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** 匯出圖檔的寬度（px）；PNG 以 2 倍解析度輸出，貼到簡報或報告才清楚 */
const EXPORT_WIDTH = 960
const PNG_SCALE = 2

/**
 * 匯出圖表（固定寬度，不受目前畫面大小影響）
 * @param {BarItem[]} items
 * @param {Omit<BarChartOptions, 'width' | 'onHover'>} opts
 * @param {'png' | 'svg'} format
 * @param {string} fileName 含副檔名
 * @returns {Promise<void>}
 */
export async function exportBarChart (items, opts, format, fileName) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  drawBarChart(el, items, { ...opts, width: EXPORT_WIDTH })
  const svgBlob = new Blob([new XMLSerializer().serializeToString(el)], { type: 'image/svg+xml;charset=utf-8' })
  if (format === 'svg') {
    download(svgBlob, fileName)
    return
  }
  const url = URL.createObjectURL(svgBlob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = EXPORT_WIDTH * PNG_SCALE
    canvas.height = Number(el.getAttribute('height')) * PNG_SCALE
    const ctx = canvas.getContext('2d')
    if (ctx === null) throw new Error('瀏覽器不支援 canvas')
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    /** @type {Blob | null} */
    const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    if (png === null) throw new Error('無法產生 PNG')
    download(png, fileName)
  } finally {
    URL.revokeObjectURL(url)
  }
}
