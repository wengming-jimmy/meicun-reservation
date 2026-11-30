# 梅村日本料理 訂席系統

- `index.html`：前台訂位（依日期／時段顯示 29 個用餐地點，可新增、修改、刪除）
- `admin.html`：後台檢視（密碼登入，依日期區間／時段／區域篩選、搜尋、匯出 CSV）
- `config.js`：填入 Google Apps Script 網頁應用程式網址、用餐地點清單
- `gas/Code.gs`：Google 試算表後端 API

必填：客戶名稱、電話/手機、時間、人/桌數，以及日期、用餐地點。價格為選填；未填時試算表維持空白，前後台顯示「未填」，與實際填寫 0 元區分。金額合計只計入已填價格。

## 套用到現有系統

1. 先備份現有 Apps Script 程式。開啟原本綁定的試算表 →「擴充功能」→「Apps Script」；在 `var REQUIRED` 移除 `price: '價格'`，保留其他欄位並儲存。若現有程式與本倉庫版本相同，也可使用 `gas/Code.gs`，但不要覆蓋其他尚未合併的變更。
2. 在 Apps Script 點「部署」→「管理部署作業」，編輯既有網頁應用程式部署，選擇「新版本」並部署。保留現有部署和執行身分，避免改變 API 網址或存取權限；不用重新執行 `setup`。
3. 將 `index.html`、`admin.html` 與 `gas/Code.gs` 的變更更新到正確 GitHub 倉庫並部署 GitHub Pages；保留原本的 `config.js`，使前端繼續使用現有 Apps Script 網址。
4. 頁面更新後重新整理，以不填價格新增／修改一筆事先約定的測試資料，核對成功及試算表欄位為空，再測試填入 0 與其他金額，確認顯示和原有必填驗證均正常。測試資料僅依使用者授權刪除。

Apps Script 和 GitHub Pages 是兩個不同的部署，僅推送 GitHub 不會更新既有的 Apps Script API。價格為空的資料不納入已填價格合計，不代表價格為零。

## 本機模擬測試

安裝 Node.js 後，在專案目錄執行 `node tests/price.test.js`。測試使用記憶體中的假試算表，不連線或修改正式資料。

## 部署 Apps Script
1. 開啟試算表 → 擴充功能 → Apps Script，貼上 `gas/Code.gs` 全部內容並儲存。
2. 上方函式選 `setup` → 執行 → 允許授權。
3. 部署 → 新增部署作業 → 類型「網頁應用程式」；執行身分「我」；存取權「所有人」→ 部署。
4. 複製網址（結尾 /exec）貼到 `config.js` 的 `MEICUN_API`。
5. 後台預設密碼 `[REDACTED]`，可在 Apps Script「專案設定 → 指令碼屬性」修改 `ADMIN_PASS`。
