# 諮商管理系統（counseling-talk-app）

目前版本：1.2.7

## 技術架構

| 項目 | 版本／說明 |
|---|---|
| Node.js | 24 以上（`package.json` 的 `engines`） |
| Web 框架 | Express 5 |
| ORM | Sequelize 6 + tedious（SQL Server） |
| 前端 | Vue 3 + Vite + Naive UI + FullCalendar（`frontend/`），建置後由 Express 同一個 port 提供；空間排程用的 FullCalendar 付費外掛採非商業授權（`CC-Attribution-NonCommercial-NoDerivatives`） |
| 認證 | JWT（httpOnly cookie）+ 可撤銷的 refresh token，登入驗證走校內 REST API |
| 型別 | JSDoc + `// @ts-check`，外部輸入用 zod 驗證，`npm run typecheck` 檢查 |
| 測試 | `node:test`：記憶體 SQLite（`npm test`）或 SQL Server 測試庫（`npm run test:mssql`） |

正式機以反向代理伺服器處理 HTTPS，再轉到 Node 的 8050（`web.config` 是舊的 IIS 反向代理設定）。

## 目錄結構

```
app.js                 Express 設定：/api/v1、提供 Vue 前端（public/）、舊網址轉址、錯誤處理
bin/www                啟動 HTTP 伺服器與通知定時工作
ecosystem.config.js    pm2 啟動設定（正式機）
lib/
  auth/tokens.js       JWT 簽發驗證、refresh token 輪替與撤銷
  auth/middleware.js   requireApiAuth / requirePermission / CSRF 檢查
  access.js            角色權限：權限項目、資料範圍、角色設定快取
  reportProcs.js       報表預存程序的修正內容（migration 與測試庫共用）
  captcha.js           登入圖形驗證碼（4 碼數字，SVG 筆畫）
  rateLimit.js         每 IP 次數限制
  notify.js            發送站內通知
  audit.js             寫入操作紀錄（只記欄位名稱，不存資料內容）
  jobs/notifications.js 晤談紀錄待填檢查、每日早上的今日晤談通知、清除 90 天前通知與 3 年前操作紀錄（每小時）
  errors.js            ApiError 與常用錯誤
  errorHandler.js      錯誤轉成 problem+json
  validate.js          zod 驗證與共用欄位
  schoolProfile.js     教務處學生資料查詢與欄位對應
  birthday.js          生日與年齡換算（台灣時區）
  environment.js       判斷正式／測試／開發環境（畫面上方的環境提醒）
  respond.js           統一成功回應 { data, meta }
  roles.js             預設角色代碼、系統帳號 id
  password.js          本機密碼雜湊
  dbConfig.js          資料庫連線設定（讀 .env，程式與 sequelize-cli 共用）
services/authApi.js    校內帳號密碼驗證 API
routes/api/v1/         RESTful API（JSON）
models/                Sequelize 模型；types.js 為 JSDoc 型別
migrations/            資料庫異動
docs/intake-api.md     學生預約 API 串接說明（提供給對方系統）
scripts/dev.js         開發模式（前端持續編譯＋後端自動重啟，單一 port）
scripts/test-db/       SQL Server 測試庫建立與測試執行
test/                  API 測試
frontend/              Vue 前端原始碼（Vite 專案，編譯到 public/）
public/                前端建置結果（npm run build 產生，不進版控）
  src/api/client.js    呼叫 /api/v1（problem+json 錯誤、401 導回登入）
  src/auth.js          目前登入者
  src/router.js        前端路由與權限
  src/theme.js         主題色彩（Naive UI themeOverrides）
  src/layouts/         側欄版型
  src/components/      通知鈴鐺、個人化設定、修改密碼、頁尾
  src/views/           各功能頁面
```

## 安裝與執行

```powershell
npm ci
```

```powershell
npm run build
```

`npm run build` 會安裝前端套件並把前端編譯到後端的 `public/`（建置結果，不進版控），Express 直接提供，開發與正式都只用一個 port（8050）。

1. 複製 `.env.example` 為 `.env`，填入 `AUTH_API_KEY`、`JWT_SECRET`（產生方式寫在 `.env.example`）。
2. 在 `.env` 填入資料庫連線（`DB_HOST`、`DB_NAME`、`DB_USER`、`DB_PASSWORD` 等），設定由 `lib/dbConfig.js` 讀取，程式與 sequelize-cli 共用。
3. 執行資料庫異動（見下方「資料庫異動」）。

```powershell
npm start
```

開發時同樣只用一個 port：`npm run dev` 會同時持續編譯前端到 `public/`，並在後端檔案變更時自動重啟。瀏覽 http://localhost:8050，改完前端重新整理瀏覽器即可（第一次執行前先 `npm --prefix frontend ci`）：

```powershell
npm run dev
```

檢查型別與執行測試：

```powershell
npm run typecheck
```

```powershell
npm run typecheck:web
```

```powershell
npm test
```


### 正式機部署（pm2）

正式機以 pm2 執行，反向代理伺服器（處理 HTTPS）轉到 8050。pm2 的設定在 `ecosystem.config.js`：程式名稱 `counseling-talk-app`、固定只跑一個執行個體（驗證碼與定時工作都在程式內，不可開 cluster）、異常結束自動重啟、`NODE_ENV=production`。其餘設定（埠號、資料庫、金鑰）仍由 `.env` 決定。

`public/` 不進版控，每次更新都要在正式機重新建置。在專案目錄依序執行：

```powershell
git pull
```

```powershell
npm ci
```

```powershell
npm run build
```

```powershell
npm run db:migrate -- --env production
```

**第一次**改用這個設定檔啟動（舊的程式若用別的名稱跑在 pm2 上，先用 `pm2 list` 查名稱、`pm2 delete <舊名稱>` 移除）：

```powershell
pm2 start ecosystem.config.js
```

```powershell
pm2 save
```

**之後每次更新**：

```powershell
pm2 restart ecosystem.config.js --update-env
```

- 正式機需要 Node.js 24 以上。
- 更新前比對 `.env.example`，`.env` 缺的參數鍵要補上。
- 有新的 migration 時要先執行；已執行過的不會重複執行。
- 查看狀態與日誌：`pm2 list`、`pm2 logs counseling-talk-app`。
- 反向代理要轉送 `X-Forwarded-For`、`X-Forwarded-Proto` 標頭（Nginx Proxy Manager 預設會送），程式才拿得到使用者真正的 IP。上線後到「操作紀錄」看 IP 欄：若每筆都是代理伺服器的位址，代表標頭沒送到或 `TRUST_PROXY` 要調整。

### 環境提醒

非正式環境時，每個頁面（含登入頁）最上方會固定顯示提醒列，瀏覽器分頁標題也會加上前綴：

| 條件 | 提醒 |
|---|---|
| `NODE_ENV=development`（一律連測試庫） | 黃色「測試環境」 |
| `NODE_ENV=production`，但 `DB_NAME` 含 `test` | 黃色「測試環境」 |
| `NODE_ENV=production`，連正式庫 | 不顯示（正式機） |

### SQL Server 測試庫

預設的 `npm test` 用記憶體 SQLite，速度快但測不到 SQL Server 專屬的行為（預存程序、篩選式唯一索引、交易鎖定）。要在 SQL Server 上跑同一套測試：

1. DBA 在正式資料庫所在的 SQL Server 執行 [scripts/test-db/create-database.sql](scripts/test-db/create-database.sql)：建立空的 `Counseling_test`，並把程式使用的登入帳號設為 db_owner（先把檔內 `<DB_USER>` 換成實際帳號）。
2. 建立結構：執行全部 migration，並從正式庫唯讀複製函式、檢視、預存程序（指向正式庫自身的名稱會改成測試庫，連結伺服器的教務資料照常讀取）。
   ```powershell
   npm run test:db:setup
   ```
3. 執行測試（**會清空測試庫全部資料表**，必須加 `--wipe` 才會執行）：
   ```powershell
   npm run test:mssql -- --wipe
   ```

安全機制：測試庫名稱必須含 `test` 且不可等於 `DB_NAME`，清空前也會再檢查一次連線中的資料庫名稱。
## 環境變數

| 名稱 | 必填 | 說明 |
|---|---|---|
| `NODE_ENV` | | `production`：連正式庫（`DB_*`）、不印 SQL、登入 cookie 預設只走 HTTPS；`development`：連測試庫（`TEST_DB_*`） |
| `PORT` | | 服務埠號，反向代理目前轉到 8050 |
| `DB_HOST` | ✔ | 正式資料庫主機 |
| `DB_PORT` | | 連接埠，預設 1433 |
| `DB_NAME` | ✔ | 正式資料庫名稱 |
| `DB_USER` | ✔ | 連線帳號 |
| `DB_PASSWORD` | ✔ | 連線密碼 |
| `DB_TIMEZONE` | | 時區，預設 `+08:00` |
| `DB_ENCRYPT` | | 是否加密連線，預設 false |
| `DB_TRUST_SERVER_CERTIFICATE` | | 加密連線且為自簽憑證時設 true |
| `DB_LOGGING` | | 是否印出 SQL；未設定時 development 印、production 不印 |
| `TEST_DB_NAME` | 開發時 ✔ | 測試資料庫名稱，開發模式與 `test:mssql` 使用；須含 test 且不可等於 `DB_NAME` |
| `TEST_DB_HOST`、`TEST_DB_PORT`、`TEST_DB_USER`、`TEST_DB_PASSWORD` | | 測試庫連線；留空沿用 `DB_*` |
| `SEQUELIZE_CONFIG` | | 測試用：改用指定的 JSON 設定檔 |
| `AUTH_API_URL` | ✔ | 校內驗證 API 網址 |
| `AUTH_API_KEY` | ✔ | 校內驗證 API 金鑰（`X-Auth-Key`） |
| `AUTH_API_TIMEOUT_MS` | | 驗證 API 逾時，預設 8000 |
| `JWT_SECRET` | ✔ | JWT 簽章金鑰，至少 32 字元，未設定時不會啟動 |
| `COOKIE_SECURE` | | 登入 cookie 只走 HTTPS；未設定時 production 為 true。正式站若只有 HTTP 要設 `false` |
| `TRUST_PROXY` | | 反向代理層數（預設 `1`）或代理伺服器的 IP（逗號分隔）；用來取得使用者真正的 IP。建議設成代理的 IP，並用防火牆限制 8050 只讓代理連線 |

## 登入與權杖

- 驗證碼：登入前先 `GET /api/v1/auth/captcha` 取得 4 碼數字圖形驗證碼（SVG，數字以筆畫繪製，不含文字）。答案只存在伺服器，2 分鐘有效、驗一次即作廢；每次送出登入後前端都會換新圖。
- 登入：`POST /api/v1/auth/login`（`account`、`password`、`captchaId`、`captchaCode`）。先驗驗證碼（錯誤回 400，`errors.captchaCode`），再呼叫校內驗證 API；通過就以帳號比對本機使用者，沒通過則改比對本機密碼（本機專用帳號）。
- 驗證服務故障時回 503「服務暫時無法使用」，不會當成密碼錯誤；帳號不存在、未開通、密碼錯誤都回同一訊息與 401，失敗回應時間至少 800ms。
- Access token：JWT，15 分鐘，cookie `at`。Refresh token：隨機字串，7 天，cookie `rt`，資料庫只存 SHA-256 雜湊。兩者皆 `httpOnly`、`SameSite=Strict`。
- Access token 過期時，伺服器會自動用 refresh token 換發（前端不用處理）；每次換發都輪替 refresh token，舊的在 30 秒寬限期後再被使用會視為外洩，整組撤銷。
- 登出、改密碼、管理者停用帳號或調整權限時，該使用者的 refresh token 立即撤銷。
- 速率限制：每個 IP 每 5 分鐘登入最多 30 次、取驗證碼最多 60 次，超過回 429 與 `Retry-After`。
- CSRF：API 的寫入類請求必須帶 `X-Requested-With: XMLHttpRequest`（前端 `src/api/client.js` 已自動帶上）。

## API 規範（/api/v1）

- 資源用複數名詞，id 放路徑；`GET` 讀取、`POST` 新增（201 + `Location`）、`PATCH` 部分更新、`DELETE` 刪除（204）。
- 請求與回應皆為 JSON。成功：`{ "data": ..., "meta": { "total": 12 } }`；清單支援選填的 `page`、`pageSize`。
- 失敗：`application/problem+json`（RFC 9457），例如：

```json
{ "type": "about:blank", "title": "資料驗證失敗", "status": 422, "errors": { "title": "必填" }, "instance": "/api/v1/rooms" }
```

| 狀態碼 | 意義 |
|---|---|
| 400 | 請求格式錯誤、驗證碼錯誤 |
| 401 | 未登入或登入已逾時 |
| 403 | 權限不足、缺少 `X-Requested-With` |
| 404 | 找不到資料 |
| 409 | 資料重複或狀態衝突 |
| 422 | 欄位驗證失敗（訊息為繁體中文） |
| 429 | 次數過多（登入、取驗證碼） |
| 503 | 外部服務故障 |

### 端點一覽

| 資源 | 端點 | 權限 |
|---|---|---|
| 認證 | `GET /auth/captcha`、`POST /auth/login`、`POST /auth/logout`、`GET /auth/me` | captcha/login/logout 不需登入 |
| 個人設定 | `GET/PATCH /me/preferences`、`PUT /me/password` | 本人 |
| 站內通知 | `GET /me/notifications?unreadOnly=&page=&pageSize=`、`GET /me/notifications/unread-count`、`POST /me/notifications/:id/read`、`POST /me/notifications/read-all`、`DELETE /me/notifications/:id`（未讀回 409）、`DELETE /me/notifications/read`（清除全部已讀） | 本人 |
| 參考資料 | `GET /lookups/levels`、`processes`、`identities`、`sources`、`close-items`、`themes?parentId=`、`staff` | 登入者（快取 5 分鐘） |
| 空間 | `GET /rooms[?includeDisabled=true]`、`GET /rooms/:id`、`POST /rooms`、`PATCH/DELETE /rooms/:id` | 讀取：登入者；寫入與 includeDisabled：管理者 |
| 行事曆 | `GET /events?start=&end=`、`GET /events/:id`、`POST /events`（`weekrepeat` 0～52）、`PATCH/DELETE /events/:id` | 改刪：管理者、個管員、建立者、被指派心理師 |
| 個案 | `GET /cases?q=&status=open\|closed\|all`、`GET /cases/:id`、`POST /cases`、`PATCH /cases/:id`、`DELETE /cases/:id` | 依角色範圍；修改限管理者、個管員；刪除限管理者 |
| 學生預約 | `GET /intake-requests?status=pending\|scheduled\|cancelled\|all`、`GET /intake-requests/:id`、`POST /intake-requests/:id/schedule`、`POST /intake-requests/:id/cancel` | `intake.manage` |
| 學生預約收件 | `POST /external/intake-requests` | 其他系統以金鑰呼叫，見 `docs/intake-api.md` |
| 結案 | `GET/POST/PATCH /cases/:id/closure` | 依角色範圍；建立結案與個案改為已結案在同一交易 |
| 晤談紀錄 | `GET /talk-records?q=&levelIds=1,2`、`GET /talk-records/:id`、`GET/POST /cases/:caseId/talk-records`、`PATCH/DELETE /talk-records/:id` | 新增：管理者、該個案個管員與心理師；改刪：輸入者本人或管理者 |
| 基本資料 | `GET /members?q=`、`GET /members/:uid`、`POST /members`、`PATCH /members/:uid`、`GET /members/:uid/school-profile`、`POST /members/:uid/sync-school-profile`（開啟時同步教務處資料） | 登入者；不提供刪除（405） |
| 使用者 | `GET /users`、`GET /users/roles`、`GET /users/:id`、`POST /users`、`PATCH /users/:id` | `user.manage`；不可停用自己，也不可把自己改成沒有 `user.manage` 的角色 |
| 角色 | `GET /roles/meta`、`GET /roles`、`GET /roles/:id`、`POST /roles`、`PATCH /roles/:id`、`DELETE /roles/:id` | `user.manage`；不可拿掉自己角色的 `user.manage`、不可刪除自己的角色；仍有帳號使用的角色不可刪（409） |
| 報表 | `GET /reports/dept-talk-counts?from=&to=` | 登入者 |
| 報表 | `GET /reports/talk-records?from=&to=`、`/reports/cases?from=&to=`、`/reports/psy-leaves?semester=` | 管理者 |
| 操作紀錄 | `GET /audit-logs/meta`、`GET /audit-logs?from=&to=&account=&action=&resource=&resourceId=&q=&page=&pageSize=` | `audit.view` |
| 操作紀錄 | `POST /audit-logs/exports`（前端匯出 Excel 後回報，`resource` 限 `report`／`calendar`／`user`） | 登入者 |

（以上路徑皆以 `/api/v1` 開頭）

## 操作紀錄

「系統設定 → 操作紀錄」可依日期、使用者、動作、對象查詢（需要 `audit.view` 權限）。紀錄保留 3 年，每小時的定時工作會清除更舊的資料。

| 動作 | 記錄時機 |
|---|---|
| 登入／登入失敗／登出 | 登入失敗記錄輸入的帳號與原因（驗證碼錯誤、帳密錯誤、服務無法使用），不記密碼 |
| 新增／修改／刪除 | 個案、結案紀錄、晤談紀錄、基本資料、行事曆事件、使用者、角色、空間 |
| 查看 | 開啟基本資料、晤談紀錄、結案紀錄 |
| 查詢 | 統計報表（區間與筆數） |
| 匯出 | 報表、行事曆、權限清單的 Excel，以及報表圖表的 PNG／SVG（由前端回報） |

- 修改只記**欄位名稱**（例如「修改：晤談內容、危機評估」），不存資料內容，避免操作紀錄變成第二份敏感資料；角色記錄權限的增減項目。
- 每筆記錄帳號、姓名、IP、瀏覽器。寫入失敗只記到主控台，不影響原本的操作。

## 學生預約

學生在其他系統填寫「個別諮商（輔導）預約表」，由對方伺服器呼叫 `POST /api/v1/external/intake-requests` 送入，存放在 `IntakeRequests` 資料表。串接說明 [docs/intake-api.md](docs/intake-api.md) 可直接提供給對方。

1. 收件後，具備 `intake.manage` 權限的人會收到站內通知，行事曆上方的「學生預約」清單也會列出。
2. 點選預約或通知，會自動帶入學生資料、預約項目、主題、測驗與希望時間；選心理師、時間、空間後送出。
3. 送出時才建立基本資料與個案（以教務處資料為準，查無此人時用預約表內容），並排入行事曆、通知心理師。學生已有未結案個案時沿用該個案。

- 設定：`INTAKE_API_KEY`（至少 32 字元，留空即不開放）、`INTAKE_ALLOWED_IPS`（允許的來源 IP，留空不限制）。
- 對方的預約編號 `requestId` 唯一，重送不會重複建立。

## 統計圖表

「統計資料」的四個報表查詢後，會在表格上方顯示 D3.js 橫條圖，可切換分類（系所、學院、年級、主題、危機評估等）與計算方式（人次／人數等）。最多顯示 20 項，其餘合併成一項。圖表可匯出 PNG（1920 px 寬）或 SVG，檔名含分類與查詢期間。

- `frontend/src/utils/barChart.js`：繪圖與匯出
- `frontend/src/views/reports/ReportChart.vue`：圖表元件；各報表的分類與計算方式設定在各自頁面的 `chart`

## 站內通知

右上角鈴鐺每 60 秒更新未讀數，通知保留 90 天。操作者本人不會收到自己造成的通知。已讀的通知可以單筆清除，或在通知頁按「清除已讀」一次清除；未讀的不會被清除。清除只標記 `clearedAt` 不再顯示，資料仍留到 90 天期滿，避免同一事件重複通知。

| 種類 | 何時發送 | 收件者 |
|---|---|---|
| 個案指派 | 建立個案、改派心理師、行事曆排程時指派 | 被指派的心理師 |
| 新增排程 | 替別人新增行事曆事件（每週重複只發一則） | 被指派的心理師 |
| 排程異動／取消 | 事件時間或空間變更、事件刪除 | 被指派的心理師與建立者 |
| 個案結案 | 建立結案紀錄 | 個管員與心理師 |
| 學生預約 | 其他系統送入新的預約 | 具備 `intake.manage` 權限的人 |
| 今日晤談 | 每天早上 7 點，列出當天排定晤談的個案與時間，每人彙整成一則；當天沒有晤談就不發。7 點時程式沒在執行，中午前啟動會補發，只列還沒結束的晤談 | 被指派的心理師 |
| 紀錄待填 | 晤談已結束、事件未連結紀錄且心理師當天沒有該個案紀錄（每小時檢查最近 7 天，每個事件只通知一次） | 被指派的心理師 |

從行事曆事件填寫晤談紀錄時會帶 `calendarId`，紀錄建立後該事件的 `talkId` 會指向紀錄（`0` 表示尚未連結）。

## 角色與權限

角色在「系統設定 → 角色管理」維護，每個角色設定一個**資料範圍**與一組**權限**，修改後該角色的使用者立即生效（不必重新登入）。權限項目固定在 `lib/access.js`，角色可以自由新增、改名、刪除（仍有帳號使用時不可刪）。

| 資料範圍 | 個案 | 晤談紀錄 |
|---|---|---|
| `all` 全部個案 | 全部 | 全部 |
| `managed` 自己擔任個管員的個案 | `caseManage` 是自己 | 這些個案的紀錄 |
| `assigned` 指派給自己的個案 | `caseAssign` 是自己且未結案 | 只看自己輸入的 |

| 權限 | 說明 |
|---|---|
| `case.create` | 新增個案 |
| `case.edit` | 修改個案（改派心理師、個管員等） |
| `case.delete` | 刪除個案 |
| `case.close` | 填寫／修改結案紀錄 |
| `intake.manage` | 處理學生預約：收到通知、安排初談、取消預約（migration `20261226000002` 預設給角色 1） |
| `talk.manageAll` | 修改／刪除他人的晤談紀錄（含已結案個案）；沒有時只能改自己輸入、個案未結案的紀錄 |
| `event.manageAll` | 修改／刪除所有行事曆事件；沒有時只能改自己建立或指派給自己的事件 |
| `report.full` | 晤談紀錄、個案紀錄、心理假報表（學群系所統計所有人都能看） |
| `room.manage` | 空間設定 |
| `user.manage` | 使用者管理與角色管理 |
| `audit.view` | 查看操作紀錄（migration `20261220000003` 預設給角色 1） |

既有四個角色由 migration `20261220000001` 設定成與原本程式寫死的行為相同：

| 代碼 | 正式資料庫名稱 | 資料範圍 | 權限 |
|---|---|---|---|
| 1 | 總個管員 | 全部 | 全部 |
| 2 | 專任心理師 | 自己擔任個管員 | 新增／修改個案、結案、管理所有行事曆事件 |
| 3 | 兼任心理師 | 指派給自己 | 結案 |
| 4 | 實習心理師 | 指派給自己 | 結案 |

## 資料庫異動

階段一、三新增的 migration：

| 檔案 | 內容 |
|---|---|
| `20261219000001-add-token-version-to-user-data.js` | `UserData.tokenVersion` |
| `20261219000002-create-refresh-token.js` | `RefreshTokens` 資料表 |
| `20261219000003-add-unique-indexes.js` | 唯一索引（防重複建立）。**執行前請先用檔案內的檢查 SQL 確認既有資料沒有重複** |
| `20261219000004-create-notification.js` | `Notifications` 資料表（站內通知） |
| `20261220000003-create-audit-log.js` | `AuditLogs` 資料表（操作紀錄），並把 `audit.view` 權限加給角色 1 |
| `20261226000001-add-notification-cleared-at.js` | 站內通知新增 `clearedAt`（清除已讀通知的時間） |
| `20261226000002-create-intake-request.js` | `IntakeRequests` 資料表（學生預約），並把 `intake.manage` 權限加給角色 1 |
| `20261220000002-fix-report-procs.js` | 修正三支報表預存程序：結束日整天都算、學群系所「人數」改為不重複學生、排除已刪除的個案／晤談紀錄（修改內容見 `lib/reportProcs.js`，執行時讀出現有定義局部取代，不把連結伺服器位址放進版控） |
| `20261220000001-add-role-permissions.js` | `UserAuths` 加上 `description`、`dataScope`、`permissions`（角色管理），並設定既有四個角色 |

```powershell
npx sequelize-cli db:migrate --env production
```

`.sequelizerc` 已指定讀取 `lib/dbConfig.js`，連線一樣來自 `.env`。

## 更新日誌

- 20200929 第一版初始化
- 20230320 換語言由 PHP 改成 Node.js
- 20250930 更新報表欄位
- 20261226 新增學生預約：其他系統經 API 送入預約表，管理者收到通知後在行事曆安排（需執行 migration `20261226000002`，並設定 `INTAKE_API_KEY`）
- 20261226 新增每日早上的今日晤談通知；已讀通知可單則或全部清除（需執行 migration `20261226000001`）；四個統計報表加上 D3.js 圖表，可匯出 PNG／SVG；補齊 Model 與資料庫的欄位定義
- 20261225 非正式環境時，每頁最上方固定顯示「測試環境」提醒；資料庫改由 `NODE_ENV` 自動選用（production 連 `DB_*`、development 連 `TEST_DB_*`），開發時不會連到正式資料；`.env` 重新分組；`npm run test:mssql` 須加 `-- --wipe` 才會執行
- 20261222 頁尾版權改為「亞東科技大學 諮商中心」，年份取自建置日期（不需手動更新），不再顯示完整建置時間
- 20261221 修正行事曆開啟舊事件時出現「Too small: expected number to be >0」（舊資料以 0 表示無個案／空間，API 改回傳 null）；驗證錯誤訊息一律為繁體中文
- 20261220 新增 pm2 啟動設定（`ecosystem.config.js`）；反向代理改由 `TRUST_PROXY` 設定層數或代理 IP
- 20261220 新增操作紀錄（登入登出、資料異動、系統設定、查看個案資料與匯出；保留 3 年）
- 20261220 修正報表：查詢結束日當天的紀錄會算進去、學群系所「人數」改為不重複學生；開啟基本資料時自動依教務處資料更新系所、年級、班級、聯絡方式、緊急聯絡人
- 20261220 行事曆可匯出目前顯示區間的事件（Excel）；諮商紀錄可依燈號（危機評估）篩選；使用者管理預設不顯示停用帳號
- 20261220 新增角色管理（角色的資料範圍與權限可自行設定）；前端一律編譯到後端 public/，開發與正式都只用一個 port
- 20261219（階段三）前端改為 Vue 3 + Naive UI 單頁應用，新風格；登入加入圖形驗證碼與次數限制；新增站內通知；移除 Pug 頁面
- 20261219 升級 Node.js 24、Express 5；登入改用校內 REST API；session 改為 JWT；API 改為 RESTful（/api/v1）；修正非同步與 ORM 用法；加入 JSDoc 型別檢查與 API 測試
