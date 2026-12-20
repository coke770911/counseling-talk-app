// @ts-check
'use strict'

/**
 * pm2 啟動設定
 *
 * 第一次啟動（在專案目錄執行）：
 *   pm2 start ecosystem.config.js
 *   pm2 save
 * 之後更新程式：
 *   pm2 restart ecosystem.config.js --update-env
 *
 * 連線、金鑰等設定一律放在 .env（程式啟動時讀取），這裡不放機密。
 */

/**
 * @typedef {object} Pm2App
 * @property {string} name
 * @property {string} script
 * @property {string} cwd
 * @property {string} interpreter
 * @property {'fork' | 'cluster'} exec_mode
 * @property {number} instances
 * @property {boolean} watch
 * @property {boolean} autorestart
 * @property {number} max_restarts
 * @property {string} min_uptime
 * @property {number} exp_backoff_restart_delay
 * @property {string} max_memory_restart
 * @property {number} kill_timeout
 * @property {boolean} time
 * @property {Record<string, string>} env
 */

/** @type {{ apps: Pm2App[] }} */
module.exports = {
  apps: [
    {
      name: 'counseling-talk-app',
      script: 'bin/www',
      cwd: __dirname,
      // bin/www 沒有副檔名，明確指定用 node 執行
      interpreter: 'node',
      // 只能跑一個執行個體：驗證碼答案存在記憶體、定時工作（通知、清除舊資料）也在程式內，
      // 開多個（cluster）會造成驗證碼驗不過、定時工作重複執行
      exec_mode: 'fork',
      instances: 1,
      watch: false,
      // 異常結束時自動重啟；10 秒內又結束視為啟動失敗，連續 10 次就停止（避免無限重啟）
      autorestart: true,
      max_restarts: 10,
      min_uptime: '10s',
      exp_backoff_restart_delay: 1000,
      max_memory_restart: '512M',
      kill_timeout: 5000,
      // 日誌加上時間（日誌位置：PM2_HOME\logs，用 pm2 logs counseling-talk-app 查看）
      time: true,
      env: {
        // .env 不會覆蓋這裡已設定的值；埠號等其他設定仍由 .env 決定
        NODE_ENV: 'production'
      }
    }
  ]
}
