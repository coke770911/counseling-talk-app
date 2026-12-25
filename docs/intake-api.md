# 諮商預約 API 串接說明

學生在貴系統送出「諮商中心個別諮商（輔導）預約表」後，請由**貴系統的伺服器**呼叫此 API，把預約資料送到諮商系統。諮商中心收到後會由專人聯絡學生安排時間。

## 連線資訊

| 項目 | 內容 |
|---|---|
| 網址 | `https://talk.aeust.edu.tw/api/v1/external/intake-requests` |
| 方法 | `POST` |
| 格式 | JSON，UTF-8 編碼 |
| 驗證 | 標頭 `Authorization: Bearer <金鑰>` |
| 次數限制 | 每個來源 IP 每分鐘 120 次 |

- 金鑰由諮商系統管理者另外提供，請存放在伺服器端設定中。
- **請勿從瀏覽器（前端 JavaScript）直接呼叫**，否則金鑰會外洩。
- 請先提供貴系統主機的對外 IP，以便加入允許清單。

## 請求欄位

| 欄位 | 型別 | 必填 | 對應表單 | 說明 |
|---|---|---|---|---|
| `requestId` | 文字 | 是 | — | 貴系統的預約編號，每筆預約不可重複，最多 50 字 |
| `account` | 文字 | 是 | 學號/帳號 | 最多 20 字，限英文、數字與 `.` `_` `-` |
| `name` | 文字 | 是 | 姓名 | 最多 50 字 |
| `unit` | 文字 | 否 | 班級/單位 | 最多 100 字 |
| `mobile` | 文字 | 是 | 聯絡手機 | 最多 30 字，限數字與 `+` `-` `(` `)` `#` 空格 |
| `services` | 文字陣列 | 是 | 預約項目 | 至少一項，請用下表代碼 |
| `topics` | 文字陣列 | 否 | 一、想要探討的主題 | 直接傳選項文字；沒有勾選可省略或傳 `[]` |
| `tests` | 文字陣列 | 否 | 二、想嘗試的心理測驗 | 直接傳選項文字；沒有勾選可省略或傳 `[]` |
| `preferredTimes` | 物件陣列 | 是 | 三、預約時間 | 1 到 3 組，依志願順序排列 |
| `preferredTimes[].start` | 文字 | 是 | 開始時間 | `YYYY-MM-DD HH:mm`，西元年、24 小時制、台灣時間 |
| `preferredTimes[].end` | 文字 | 是 | 結束時間 | 同上，必須晚於開始時間 |

`topics`、`tests` 各最多 50 項，每項最多 50 字。學生沒有填寫的預約時間請不要傳空白的組別。

### `services` 代碼

| 代碼 | 表單選項 |
|---|---|
| `counseling` | 心理師個別晤談 |
| `test` | 心理測驗 |
| `psychiatrist` | 精神科醫師個別晤談 |

### `topics` 選項文字

| 分類 | 選項 |
|---|---|
| 生活適應 | 價值混淆、自我探索、情緒困擾、經濟壓力、健康狀況、時間管理、行為困擾、性別認同、睡眠困擾、自我管理 |
| 人際關係 | 人際適應、感情問題、同儕關係、師生關係、親子關係、家庭氣氛、性平議題 |
| 學校適應 | 課堂理解、學業困擾、讀書技巧、社團經營、休學、轉(校、系)、重考、曠課、違反校規、成績1/2 |
| 前程規劃 | 升學、打工、求職技巧、技職養成、抉擇策略、職涯發展、實習適應 |

### `tests` 選項文字

大學生學習與讀書策略量表、大學生身心適應量表、賴氏人格測驗、貝克憂鬱量表、生活彩虹探索量表、生涯興趣量表、生涯信念檢核表、田納西自我概念量表、人際行為量表、推理思考測驗

## 請求範例

以下皆為虛構資料。

```http
POST /api/v1/external/intake-requests HTTP/1.1
Host: talk.aeust.edu.tw
Authorization: Bearer <金鑰>
Content-Type: application/json

{
  "requestId": "2027-000123",
  "account": "115999999",
  "name": "王小明",
  "unit": "日四技材織1年A班",
  "mobile": "0900000000",
  "services": ["counseling", "test"],
  "topics": ["情緒困擾", "同儕關係"],
  "tests": ["賴氏人格測驗"],
  "preferredTimes": [
    { "start": "2027-01-05 14:00", "end": "2027-01-05 15:00" },
    { "start": "2027-01-06 10:00", "end": "2027-01-06 11:00" }
  ]
}
```

### PHP

```php
<?php
$payload = [
    'requestId' => '2027-000123',
    'account' => '115999999',
    'name' => '王小明',
    'unit' => '日四技材織1年A班',
    'mobile' => '0900000000',
    'services' => ['counseling'],
    'topics' => ['情緒困擾'],
    'tests' => [],
    'preferredTimes' => [
        ['start' => '2027-01-05 14:00', 'end' => '2027-01-05 15:00'],
    ],
];

$ch = curl_init('https://talk.aeust.edu.tw/api/v1/external/intake-requests');
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 15,
    CURLOPT_HTTPHEADER => [
        'Content-Type: application/json',
        'Authorization: Bearer ' . getenv('INTAKE_API_KEY'),
    ],
    CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE),
]);
$body = curl_exec($ch);
$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

if ($status === 200 || $status === 201) {
    // 成功
} else {
    // 失敗：記錄 $status 與 $body，並依下方「重送方式」處理
}
```

## 回應

### 成功

```json
{
  "data": {
    "id": 15,
    "requestId": "2027-000123",
    "receivedAt": "2027-01-02T03:20:15.000Z"
  }
}
```

| 狀態碼 | 意義 |
|---|---|
| 201 | 已收件 |
| 200 | 這個 `requestId` 之前已收過，沒有重複建立 |

`id` 是諮商系統的收件編號，`receivedAt` 是 UTC 時間。

### 失敗

```json
{
  "type": "about:blank",
  "title": "資料驗證失敗",
  "status": 422,
  "errors": { "mobile": "必填", "preferredTimes.0.end": "結束時間必須晚於開始時間" },
  "instance": "/api/v1/external/intake-requests"
}
```

`errors` 只在 422 出現，鍵是欄位名稱；陣列以 `.0`、`.1` 表示第幾項（從 0 開始）。

| 狀態碼 | 原因 | 處理方式 |
|---|---|---|
| 400 | JSON 格式錯誤 | 修正後再送 |
| 401 | 沒有帶金鑰或金鑰錯誤 | 檢查 `Authorization` 標頭 |
| 403 | 來源 IP 不在允許清單 | 聯絡諮商系統管理者 |
| 409 | `requestId` 已被另一位學生的預約使用 | 檢查編號是否重複 |
| 422 | 欄位內容不正確 | 依 `errors` 修正後再送 |
| 429 | 呼叫次數過多 | 依 `Retry-After` 標頭的秒數後再送 |
| 500 | 諮商系統內部錯誤 | 稍後重送；持續發生請聯絡管理者 |
| 503 | API 尚未開放 | 聯絡諮商系統管理者 |

## 重送方式

- 逾時、連線失敗、429 或 5xx 時，請用**相同的 `requestId` 和相同內容**重送，不會重複建立。
- 401、403、409、422 重送也不會成功，請先排除原因。
- 重送時若內容不同，**不會更新**原本的預約，仍以第一次收到的為準。
- 建議貴系統先保存預約資料，再呼叫 API，避免連線失敗時遺失。

## 注意事項

- 預約內容屬於敏感個人資料，請勿寫入一般日誌，並限制可查看的人員。
- 收件不代表已排定時間，諮商中心會再聯絡學生。此 API 不提供查詢、修改或取消。
- 預約不會有人即時查看，請在表單頁面提供緊急求助的聯絡方式。
