/**
 * 梅村日本料理 訂席系統 — Google Apps Script 後端 API
 * 資料存放於綁定的 Google 試算表「訂位」工作表。
 * 前端以 POST (Content-Type: text/plain) 傳 JSON，避免 CORS 預檢。
 */
var SHEET_NAME = '訂位';
var HEADERS = ['ID', '日期', '星期', '時段', '區域', '用餐地點', '客戶名稱', '電話/手機',
               '時間', '價格', '人/桌數', '備註', '建立時間', '更新時間'];
var REQUIRED = { name: '客戶名稱', phone: '電話/手機', time: '時間', price: '價格', people: '人/桌數' };
var WEEK = ['日', '一', '二', '三', '四', '五', '六'];

function getSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
  }
  if (sh.getLastRow() === 0) {
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold').setBackground('#1f3a5f').setFontColor('#ffffff');
    sh.getRange('B:B').setNumberFormat('@');
    sh.getRange('I:I').setNumberFormat('@');
    sh.getRange('H:H').setNumberFormat('@');
  }
  return sh;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function rowToObj_(r) {
  return {
    id: String(r[0]), date: fmtDate_(r[1]), weekday: r[2], session: r[3], zone: r[4], seat: r[5],
    name: r[6], phone: String(r[7]), time: fmtTime_(r[8]), price: r[9], people: r[10], note: r[11],
    createdAt: r[12] ? String(r[12]) : '', updatedAt: r[13] ? String(r[13]) : ''
  };
}

function fmtDate_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Taipei', 'yyyy-MM-dd');
  return String(v || '');
}
function fmtTime_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Taipei', 'HH:mm');
  return String(v || '');
}
function now_() { return Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm:ss'); }

function weekdayOf_(dateStr) {
  var p = String(dateStr).split('-');
  if (p.length !== 3) return '';
  var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  return '星期' + WEEK[d.getDay()];
}

function allRows_() {
  var sh = getSheet_();
  var n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, HEADERS.length).getValues();
}

function validate_(d) {
  var miss = [];
  for (var k in REQUIRED) {
    if (d[k] === undefined || d[k] === null || String(d[k]).trim() === '') miss.push(REQUIRED[k]);
  }
  if (!d.date) miss.push('日期');
  if (!d.seat) miss.push('用餐地點');
  if (miss.length) throw new Error('必填欄位未填：' + miss.join('、'));
  if (!/^[0-9+\-()# ]{6,20}$/.test(String(d.phone).trim())) throw new Error('電話/手機格式不正確');
}

function toRow_(id, d, createdAt) {
  return [id, "'" + String(d.date), weekdayOf_(d.date), d.session || '晚上', d.zone || '', d.seat,
          String(d.name).trim(), "'" + String(d.phone).trim(), "'" + String(d.time).trim(), d.price,
          String(d.people).trim(), d.note || '', "'" + createdAt, "'" + now_()];
}

function checkAdmin_(pass) {
  var real = PropertiesService.getScriptProperties().getProperty('ADMIN_PASS') || '[REDACTED]';
  if (String(pass || '') !== real) throw new Error('後台密碼錯誤');
}

function handle_(p) {
  var action = p.action || 'list';
  var lock = LockService.getScriptLock();
  if (action === 'create' || action === 'update' || action === 'delete') lock.waitLock(20000);
  try {
    if (action === 'list') {
      // 前台：依日期 (+時段) 取得訂位
      var rows = allRows_().map(rowToObj_).filter(function (o) {
        return o.date === p.date && (!p.session || o.session === p.session);
      });
      return { ok: true, data: rows };
    }
    if (action === 'admin') {
      checkAdmin_(p.pass);
      var data = allRows_().map(rowToObj_);
      if (p.from) data = data.filter(function (o) { return o.date >= p.from; });
      if (p.to) data = data.filter(function (o) { return o.date <= p.to; });
      data.sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); });
      return { ok: true, data: data };
    }
    var sh = getSheet_();
    if (action === 'create') {
      validate_(p.data);
      var id = Utilities.getUuid().slice(0, 8);
      var t = now_();
      sh.appendRow(toRow_(id, p.data, t));
      return { ok: true, id: id };
    }
    if (action === 'update' || action === 'delete') {
      var ids = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 1).getValues();
      var idx = -1;
      for (var i = 0; i < ids.length; i++) { if (String(ids[i][0]) === String(p.id)) { idx = i + 2; break; } }
      if (idx < 0) throw new Error('找不到這筆訂位，可能已被刪除');
      if (action === 'delete') { sh.deleteRow(idx); return { ok: true }; }
      validate_(p.data);
      var created = sh.getRange(idx, 13).getValue();
      sh.getRange(idx, 1, 1, HEADERS.length).setValues([toRow_(p.id, p.data, String(created))]);
      return { ok: true };
    }
    throw new Error('未知的動作：' + action);
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function doGet(e) {
  try { return json_(handle_(e.parameter || {})); }
  catch (err) { return json_({ ok: false, error: err.message }); }
}

function doPost(e) {
  try {
    var p = JSON.parse(e.postData.contents || '{}');
    return json_(handle_(p));
  } catch (err) { return json_({ ok: false, error: err.message }); }
}

/** 第一次在編輯器手動執行，完成授權並建立工作表 */
function setup() {
  getSheet_();
  if (!PropertiesService.getScriptProperties().getProperty('ADMIN_PASS')) {
    PropertiesService.getScriptProperties().setProperty('ADMIN_PASS', '[REDACTED]');
  }
}
