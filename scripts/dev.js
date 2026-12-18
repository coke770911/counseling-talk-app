// @ts-check
// 開發模式：只用一個 port（8050）
// 同時執行「前端持續編譯到 public/」與「後端檔案變更自動重啟」，改完前端重新整理瀏覽器即可
const { spawn } = require('node:child_process')
const path = require('node:path')

const root = path.join(__dirname, '..')
const isWin = process.platform === 'win32'

/** @type {import('node:child_process').ChildProcess[]} */
const children = []

/**
 * 啟動子程序；任一個結束就全部結束
 * @param {string} name
 * @param {string} cmd
 * @param {string[]} args
 * @returns {void}
 */
function run (name, cmd, args) {
  const child = spawn(cmd, args, { cwd: root, stdio: 'inherit', shell: isWin })
  child.on('exit', (code) => {
    console.log(`[dev] ${name} 已結束（${code ?? 'signal'}）`)
    for (const c of children) if (c !== child && c.exitCode === null) c.kill()
    process.exitCode = code ?? 1
  })
  children.push(child)
}

// 前端：vite build --watch（輸出到 public/）
run('前端編譯', 'npm', ['--prefix', 'frontend', 'run', 'dev'])
// 後端：只監看後端目錄，避免前端輸出觸發重啟
run('後端', process.execPath, [
  '--watch-path=app.js', '--watch-path=bin', '--watch-path=lib', '--watch-path=routes',
  '--watch-path=models', '--watch-path=services', '--watch-path=.env',
  '--watch-preserve-output', './bin/www'
])

/** @returns {void} */
function stopAll () { for (const c of children) if (c.exitCode === null) c.kill() }
process.on('SIGINT', stopAll)
process.on('SIGTERM', stopAll)
