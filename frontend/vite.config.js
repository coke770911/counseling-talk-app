// @ts-check
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

// 頁尾顯示的建置資訊：系統版本（根目錄 package.json）、建置時間、git commit
const rootPkg = /** @type {{ version: string }} */ (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')))
/** @returns {string} */
function gitCommit () {
  try { return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() } catch { return '' }
}
process.env.VITE_APP_VERSION = rootPkg.version
process.env.VITE_BUILD_TIME = new Date().toISOString()
process.env.VITE_BUILD_COMMIT = gitCommit()

// 前端一律編譯到後端的 public/，由 Express 同一個 port（8050）提供；
// 開發時以 vite build --watch 持續編譯（見根目錄 npm run dev）
export default defineConfig({
  plugins: [vue()],
  build: {
    outDir: '../public',
    // 輸出目錄在 frontend/ 之外，需明確允許清空（public/ 只放建置結果）
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500
  }
})
