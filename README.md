# 梅村日本料理 訂席系統

- `index.html`：前台訂位（依日期／時段顯示 29 個用餐地點，可新增、修改、刪除）
- `admin.html`：後台檢視（密碼登入，依日期區間／時段／區域篩選、搜尋、匯出 CSV）
- `config.js`：填入 Google Apps Script 網頁應用程式網址、用餐地點清單
- `gas/Code.gs`：Google 試算表後端 API

必填：客戶名稱、電話/手機、時間、價格、人/桌數。

## 部署 Apps Script
1. 開啟試算表 → 擴充功能 → Apps Script，貼上 `gas/Code.gs` 全部內容並儲存。
2. 上方函式選 `setup` → 執行 → 允許授權。
3. 部署 → 新增部署作業 → 類型「網頁應用程式」；執行身分「我」；存取權「所有人」→ 部署。
4. 複製網址（結尾 /exec）貼到 `config.js` 的 `MEICUN_API`。
5. 後台預設密碼 `[REDACTED]`，可在 Apps Script「專案設定 → 指令碼屬性」修改 `ADMIN_PASS`。
