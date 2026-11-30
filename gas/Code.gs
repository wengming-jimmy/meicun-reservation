// 梅村日本料理 訂席系統 — Google Apps Script 後端 API
// 資料存放於綁定試算表的「訂位」工作表，欄位依表頭名稱對應，缺少的欄位會自動加在最右邊。
// 前端以 POST (Content-Type: text/plain) 傳 JSON，避免 CORS 預檢。

var SHEET_NAME = '訂位';
// k: 前端欄位代號, h: 試算表表頭, t: 以文字存放
var FIELDS = [
  { k: 'id', h: 'ID' },
  { k: 'date', h: '日期', t: true },
  { k: 'weekday', h: '星期' },
  { k: 'session', h: '時段' },
  { k: 'zone', h: '區域' },
  { k: 'seat', h: '用餐地點' },
  { k: 'name', h: '客戶名稱' },
  { k: 'phone', h: '電話/手機', t: true },
  { k: 'time', h: '時間', t: true },
  { k: 'price', h: '價格' },
  { k: 'people', h: '人/桌數' },
  { k: 'note', h: '備註' },
  { k: 'createdAt', h: '建立時間', t: true },
  { k: 'updatedAt', h: '更新時間', t: true },
  { k: 'event', h: '餐會名稱' },
  { k: 'org', h: '單位名稱' },
  { k: 'email', h: '聯絡人EMAIL' }
];
var REQUIRED = { name: '客戶名稱', phone: '電話/手機', time: '時間', people: '人/桌數' };
var EDITABLE = ['date', 'session', 'zone', 'seat', 'name', 'phone', 'time', 'price', 'people', 'note', 'event', 'org', 'email'];
var WEEK = ['日', '一', '二', '三', '四', '五', '六'];

function getSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  var lastCol = sh.getLastColumn();
  var head = lastCol ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
  var added = false;
  FIELDS.forEach(function (f) {
    if (head.indexOf(f.h) < 0) { head.push(f.h); added = true; }
  });
  if (added) {
    sh.getRange(1, 1, 1, head.length).setValues([head])
      .setFontWeight('bold').setBackground('#1f3a5f').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  var col = {};
  head.forEach(function (h, i) { col[h] = i; });
  return { sh: sh, head: head, col: col };
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function fmt_(v, f) {
  if (v instanceof Date) {
    if (f.k === 'date') return Utilities.formatDate(v, 'Asia/Taipei', 'yyyy-MM-dd');
    if (f.k === 'time') return Utilities.formatDate(v, 'Asia/Taipei', 'HH:mm');
    return Utilities.formatDate(v, 'Asia/Taipei', 'yyyy-MM-dd HH:mm:ss');
  }
  if (v === null || v === undefined) return '';
  return f.k === 'price' ? v : String(v);
}

function rowToObj_(r, col) {
  var o = {};
  FIELDS.forEach(function (f) { o[f.k] = fmt_(r[col[f.h]], f); });
  return o;
}

function now_() { return Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm:ss'); }

function weekdayOf_(dateStr) {
  var p = String(dateStr).split('-');
  if (p.length !== 3) return '';
  var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  return '星期' + WEEK[d.getDay()];
}

function allRows_(S) {
  var n = S.sh.getLastRow();
  if (n < 2) return [];
  return S.sh.getRange(2, 1, n - 1, S.head.length).getValues();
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
  if (d.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(d.email).trim())) throw new Error('EMAIL 格式不正確');
}

// 把物件寫進一列（只覆蓋本系統欄位，其他欄位保留）
function fillRow_(row, obj, S) {
  FIELDS.forEach(function (f) {
    if (!(f.k in obj)) return;
    var v = obj[f.k];
    v = (v === null || v === undefined) ? '' : v;
    if (typeof v === 'string') v = v.trim();
    if (f.t && v !== '') v = "'" + v;
    row[S.col[f.h]] = v;
  });
  return row;
}

function pick_(d) {
  var o = {};
  EDITABLE.forEach(function (k) { o[k] = d[k] === undefined ? '' : d[k]; });
  if (!o.session) o.session = '晚上';
  o.weekday = weekdayOf_(o.date);
  return o;
}

function checkAdmin_(pass) {
  var real = PropertiesService.getScriptProperties().getProperty('ADMIN_PASS');
  if (!real) throw new Error('請先設定 ADMIN_PASS 指令碼屬性');
  if (String(pass || '') !== real) throw new Error('後台密碼錯誤');
}

function checkWrite_(pass) {
  var real = PropertiesService.getScriptProperties().getProperty('API_WRITE_PASS');
  if (!real || String(pass || '') !== String(real)) throw new Error('寫入密碼錯誤或尚未設定');
}

function handle_(p) {
  var action = p.action || 'list';
  var writing = (action === 'create' || action === 'update' || action === 'delete');
  if (writing) checkWrite_(p.writePass);
  var lock = LockService.getScriptLock();
  if (writing) lock.waitLock(20000);
  try {
    var S = getSheet_();
    if (action === 'list') {
      var rows = allRows_(S).map(function (r) { return rowToObj_(r, S.col); }).filter(function (o) {
        return o.date === p.date && (!p.session || o.session === p.session);
      });
      return { ok: true, data: rows };
    }
    if (action === 'admin') {
      checkAdmin_(p.pass);
      var data = allRows_(S).map(function (r) { return rowToObj_(r, S.col); });
      if (p.from) data = data.filter(function (o) { return o.date >= p.from; });
      if (p.to) data = data.filter(function (o) { return o.date <= p.to; });
      data.sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); });
      return { ok: true, data: data };
    }
    if (action === 'create') {
      validate_(p.data);
      var obj = pick_(p.data);
      obj.id = Utilities.getUuid().slice(0, 8);
      obj.createdAt = now_();
      obj.updatedAt = obj.createdAt;
      var row = fillRow_(new Array(S.head.length).fill(''), obj, S);
      S.sh.appendRow(row);
      try { notify_(obj); } catch (mailErr) { console.error(mailErr); }
      return { ok: true, id: obj.id };
    }
    if (action === 'update' || action === 'delete') {
      var n = S.sh.getLastRow();
      var ids = n > 1 ? S.sh.getRange(2, S.col['ID'] + 1, n - 1, 1).getValues() : [];
      var idx = -1;
      for (var i = 0; i < ids.length; i++) { if (String(ids[i][0]) === String(p.id)) { idx = i + 2; break; } }
      if (idx < 0) throw new Error('找不到這筆訂位，可能已被刪除');
      if (action === 'delete') { S.sh.deleteRow(idx); return { ok: true }; }
      validate_(p.data);
      var rng = S.sh.getRange(idx, 1, 1, S.head.length);
      var cur = rng.getValues()[0];
      var upd = pick_(p.data);
      upd.updatedAt = now_();
      var created = fmt_(cur[S.col['建立時間']], { k: 'createdAt' });
      upd.createdAt = created;
      rng.setValues([fillRow_(cur, upd, S)]);
      return { ok: true };
    }
    throw new Error('未知的動作：' + action);
  } finally {
    if (writing) { try { lock.releaseLock(); } catch (e) {} }
  }
}

// 新訂位通知信（收件人存在指令碼屬性 NOTIFY_EMAIL，可用逗號分隔多個）
function notify_(o) {
  var to = PropertiesService.getScriptProperties().getProperty('NOTIFY_EMAIL');
  if (!to) return;
  var lines = [
    ['日期', o.date + '（' + o.weekday + '）'], ['時段', o.session], ['時間', o.time],
    ['用餐地點', o.seat], ['餐會名稱', o.event], ['單位名稱', o.org], ['客戶名稱', o.name],
    ['電話/手機', o.phone], ['聯絡人EMAIL', o.email], ['人/桌數', o.people],
    ['價格', o.price], ['備註', o.note], ['建立時間', o.createdAt]
  ];
  var esc = function (v) { return String(v === undefined || v === null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  var rows = lines.map(function (l) {
    return '<tr><td style="padding:6px 12px;background:#f3efe6;color:#1f3a5f;white-space:nowrap">' + l[0] +
      '</td><td style="padding:6px 12px">' + esc(l[1]) + '</td></tr>';
  }).join('');
  var html = '<div style="font-family:sans-serif"><h2 style="color:#1f3a5f;border-bottom:3px solid #d9534f;padding-bottom:6px">梅村日本料理｜新訂位通知</h2>' +
    '<table style="border-collapse:collapse;font-size:14px">' + rows + '</table></div>';
  var text = lines.map(function (l) { return l[0] + '：' + (l[1] === undefined ? '' : l[1]); }).join('\n');
  MailApp.sendEmail({
    to: to,
    subject: '【梅村新訂位】' + o.date + ' ' + o.session + ' ' + o.time + '｜' + o.seat + '｜' + o.name,
    body: text,
    htmlBody: html,
    name: '梅村日本料理訂席系統'
  });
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

// 第一次在編輯器手動執行，完成授權並建立工作表／補齊欄位
function setup() {
  getSheet_();
  if (!PropertiesService.getScriptProperties().getProperty('ADMIN_PASS')) {
    throw new Error('請先設定 ADMIN_PASS 指令碼屬性');
  }
  if (!PropertiesService.getScriptProperties().getProperty('NOTIFY_EMAIL')) {
    PropertiesService.getScriptProperties().setProperty('NOTIFY_EMAIL', 'christian05222@gmail.com');
  }
}
