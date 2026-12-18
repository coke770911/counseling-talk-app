// @ts-check
'use strict'

/**
 * 登入用 4 碼數字圖形驗證碼
 * - 答案只存在伺服器記憶體，一次性（驗證後不論對錯都作廢），2 分鐘有效
 * - 圖片為 SVG，數字以隨機扭曲的筆畫路徑繪製，不含 <text>，無法直接從原始碼讀出答案
 */

const crypto = require('node:crypto')

const TTL_MS = 2 * 60 * 1000
const MAX_ENTRIES = 10_000
const WIDTH = 140
const HEIGHT = 48

/** @type {Map<string, { answer: string, expiresAt: number }>} */
const store = new Map()

/**
 * 各數字的筆畫（座標在 10 × 16 的格子內），每個數字可有多段折線
 * @type {Record<string, number[][][]>}
 */
const GLYPHS = {
  0: [[[5, 0], [8.5, 1.5], [10, 6], [10, 10], [8.5, 14.5], [5, 16], [1.5, 14.5], [0, 10], [0, 6], [1.5, 1.5], [5, 0]]],
  1: [[[2, 3.5], [5.5, 0], [5.5, 16]], [[2.5, 16], [8.5, 16]]],
  2: [[[0.5, 3.5], [3, 0.5], [7, 0.5], [9.5, 3.5], [9, 7], [0, 16], [10, 16]]],
  3: [[[0.5, 1], [9, 0.5], [4, 7], [8.5, 8.5], [10, 12.5], [6.5, 16], [0.5, 15]]],
  4: [[[7.5, 16], [7.5, 0], [0, 11], [10, 11]]],
  5: [[[9.5, 0.5], [1.5, 0.5], [0.5, 7], [6, 6], [10, 10], [8.5, 15], [3.5, 16], [0, 14]]],
  6: [[[9, 1.5], [5.5, 0], [1.5, 3.5], [0, 10.5], [3, 16], [7.5, 15.5], [10, 11.5], [7.5, 8], [2.5, 8.5], [0, 11]]],
  7: [[[0, 0.5], [10, 0.5], [4, 16]]],
  8: [[[5, 7.5], [1.5, 5], [2, 1], [5, 0], [8, 1], [8.5, 5], [5, 7.5], [1, 10.5], [1.5, 15], [5, 16], [8.5, 15], [9, 10.5], [5, 7.5]]],
  9: [[[10, 5], [8, 8], [3, 8], [0, 5], [2, 1], [6, 0], [9, 2], [10, 5], [9, 11.5], [5.5, 16], [1, 15]]]
}

const COLORS = ['#3F6E5E', '#4A6C90', '#7A5A3A', '#5E4A7A', '#2F3A36']

/** @param {number} min @param {number} max */
const rand = (min, max) => min + crypto.randomInt(0, 10_000) / 10_000 * (max - min)
/** @param {number} n */
const r1 = (n) => Math.round(n * 10) / 10

/**
 * @param {string} answer
 * @returns {string} SVG 原始碼
 */
function renderSvg (answer) {
  /** @type {string[]} */
  const parts = []
  // 背景雜訊曲線
  for (let i = 0; i < 4; i++) {
    const c = COLORS[crypto.randomInt(0, COLORS.length)]
    parts.push(`<path d="M${r1(rand(0, 20))} ${r1(rand(5, 43))} Q${r1(rand(40, 100))} ${r1(rand(-10, 58))} ${r1(rand(120, 140))} ${r1(rand(5, 43))}" stroke="${c}" stroke-width="${r1(rand(0.8, 1.6))}" fill="none" opacity="0.45"/>`)
  }
  // 數字
  const cellW = WIDTH / 4
  answer.split('').forEach((ch, i) => {
    const glyph = GLYPHS[ch]
    const scale = rand(1.55, 1.85)
    const angle = rand(-0.28, 0.28)
    const cx = cellW * i + cellW / 2 + rand(-4, 4)
    const cy = HEIGHT / 2 + rand(-3, 3)
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const color = COLORS[crypto.randomInt(0, COLORS.length)]
    const width = r1(rand(2.2, 3.2))
    for (const stroke of glyph) {
      const pts = stroke.map(([x, y]) => {
        const dx = (x - 5 + rand(-0.45, 0.45)) * scale
        const dy = (y - 8 + rand(-0.45, 0.45)) * scale
        return `${r1(cx + dx * cos - dy * sin)},${r1(cy + dx * sin + dy * cos)}`
      })
      parts.push(`<polyline points="${pts.join(' ')}" stroke="${color}" stroke-width="${width}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`)
    }
  })
  // 干擾點與穿越線
  for (let i = 0; i < 18; i++) {
    parts.push(`<circle cx="${r1(rand(0, WIDTH))}" cy="${r1(rand(0, HEIGHT))}" r="${r1(rand(0.6, 1.6))}" fill="${COLORS[crypto.randomInt(0, COLORS.length)]}" opacity="0.5"/>`)
  }
  parts.push(`<path d="M0 ${r1(rand(15, 33))} C${r1(rand(30, 50))} ${r1(rand(0, 48))} ${r1(rand(90, 110))} ${r1(rand(0, 48))} ${WIDTH} ${r1(rand(15, 33))}" stroke="#2F3A36" stroke-width="1.2" fill="none" opacity="0.5"/>`)
  // 打亂元素順序，避免依位置推回數字
  for (let i = parts.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1)
    ;[parts[i], parts[j]] = [parts[j], parts[i]]
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}"><rect width="100%" height="100%" fill="#F3F1EB"/>${parts.join('')}</svg>`
}

function sweep () {
  const now = Date.now()
  for (const [k, v] of store) if (v.expiresAt <= now) store.delete(k)
}

/**
 * 產生新的驗證碼
 * @returns {{ id: string, image: string, expiresIn: number }} image 為 data URI
 */
function createCaptcha () {
  if (store.size >= MAX_ENTRIES) sweep()
  if (store.size >= MAX_ENTRIES) {
    // 仍滿：移除最舊的一筆（Map 依插入順序）
    const first = store.keys().next()
    if (!first.done) store.delete(first.value)
  }
  const answer = String(crypto.randomInt(0, 10_000)).padStart(4, '0')
  const id = crypto.randomUUID()
  store.set(id, { answer, expiresAt: Date.now() + TTL_MS })
  const svg = renderSvg(answer)
  return { id, image: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`, expiresIn: TTL_MS / 1000 }
}

/**
 * 驗證並作廢（不論對錯，同一個 id 只能驗一次）
 * @param {string} id
 * @param {string} code
 * @returns {boolean}
 */
function verifyCaptcha (id, code) {
  const entry = store.get(id)
  store.delete(id)
  if (entry === undefined || entry.expiresAt <= Date.now()) return false
  const a = Buffer.from(entry.answer)
  const b = Buffer.from(code.trim())
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

/**
 * 測試專用：取得答案（只在 NODE_ENV=test 時可用）
 * @param {string} id
 * @returns {string | undefined}
 */
function peekAnswerForTest (id) {
  if (process.env.NODE_ENV !== 'test') throw new Error('peekAnswerForTest 只能在測試環境使用')
  return store.get(id)?.answer
}

module.exports = { createCaptcha, verifyCaptcha, peekAnswerForTest, renderSvg }
