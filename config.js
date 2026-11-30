// Google Apps Script 網頁應用程式網址（部署後填入）
window.MEICUN_API = 'https://script.google.com/macros/s/AKfycby-LJzDFT2JyqZUlbsFUOuxIYixRET3Kl-6YfJ5pjZwwWIWx2mJJ7CWpxltsjb7JnmbCA/exec';

// 用餐地點（依紙本訂席表）
window.MEICUN_ZONES = [
  { zone: '1 樓', seats: ['1樓 2桌 4位', '1樓 3桌 2位', '1樓 5桌 4位', '1樓 6桌 4位'] },
  { zone: '2 樓', seats: ['2樓 21桌 4位', '2樓 22桌 4位', '2樓 23桌 4位', '2樓 25桌 4位',
                         '2樓 26桌 4位', '2樓 27桌 4位', '2樓 28桌 4位', '2樓 29桌 4位'] },
  { zone: '園廳', seats: ['松園廳・松內 4位', '松園廳・松外 5位', '松園廳・松 6位',
                         '菊園廳 12位', '櫻園廳 12位', '蘭園廳 12位',
                         '竹園廳・竹內 4位', '竹園廳・竹外 4位', '梅園廳・梅內 4位', '梅園廳・梅外 4位'] },
  { zone: '3 樓', seats: ['3樓 A區'] },
  { zone: '包廂', seats: ['3樓 前段包廂 5桌', '3樓 後段包廂 5桌', '5樓 前段包廂 5桌', '5樓 後段包廂 2桌',
                         '6樓 VIP包廂 牡丹園廳 20位', '6樓 VIP包廂 百合園廳 10位'] }
];
window.MEICUN_SESSIONS = ['午餐', '晚上'];

// 只存在本次頁面執行期的 JavaScript 記憶體；不寫入任何瀏覽器儲存或檔案。
let meicunWritePass;
const MEICUN_WRITE_ACTIONS = new Set(['create', 'update', 'delete']);

function meicunIsWriteAction(action) {
  return MEICUN_WRITE_ACTIONS.has(action);
}

function meicunPasswordError(message) {
  return /(?:API_WRITE_PASS|writePass|寫入密碼|密碼錯誤)/i.test(String(message || ''));
}

async function meicunWritePassword() {
  if (meicunWritePass !== undefined) return meicunWritePass;
  const pass = window.prompt('請輸入訂位寫入共用密碼');
  if (pass === null) throw new Error('已取消寫入');
  meicunWritePass = pass;
  return meicunWritePass;
}

window.meicunApi = async function (payload) {
  if (!window.MEICUN_API || window.MEICUN_API.indexOf('http') !== 0) {
    throw new Error('尚未設定 Apps Script 網址（config.js）');
  }
  const request = { ...payload };
  if (meicunIsWriteAction(request.action)) request.writePass = await meicunWritePassword();
  let out;
  try {
    const res = await fetch(window.MEICUN_API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(request),
      redirect: 'follow'
    });
    out = await res.json();
  } catch (err) {
    throw err;
  }
  if (!out.ok) {
    if (meicunIsWriteAction(request.action) && meicunPasswordError(out.error)) meicunWritePass = undefined;
    throw new Error(out.error || '發生錯誤');
  }
  return out;
};
