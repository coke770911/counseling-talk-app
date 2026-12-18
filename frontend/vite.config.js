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

// 開發時：Vite 在 5173 提供前端，/api 轉給 Express（8050）
// 正式環境：npm run build 輸出到 frontend/dist，由 Express 同一個 port 提供
export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:8050', changeOrigin: false }
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500
  }
})
