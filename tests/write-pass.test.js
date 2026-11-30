// 本機模擬測試：只使用測試用假字串，不連線、不修改正式試算表。
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const path = require('path');

const root = path.resolve(__dirname, '..');
const config = fs.readFileSync(path.join(root, 'config.js'), 'utf8');
const gas = fs.readFileSync(path.join(root, 'gas/Code.gs'), 'utf8');

function makeContext({ promptValues = [], responses = [] } = {}) {
  const requests = [];
  const window = { MEICUN_API: 'https://example.test/api' };
  window.prompt = () => promptValues.shift();
  const context = {
    console,
    window,
    fetch: async (url, options) => {
      requests.push({ url, options, body: JSON.parse(options.body) });
      const out = responses.length ? responses.shift() : { ok: true, data: [] };
      return { json: async () => out };
    }
  };
  vm.createContext(context);
  vm.runInContext(config, context);
  return { context, requests };
}

function makeGasBackend(properties = {}) {
  const rows = [];
  const counters = { sheet: 0, lock: 0 };
  const headers = ['ID', '日期', '星期', '時段', '區域', '用餐地點', '客戶名稱', '電話/手機', '時間', '價格', '人/桌數', '備註', '建立時間', '更新時間', '餐會名稱', '單位名稱', '聯絡人EMAIL'];
  rows.push(headers.slice());
  const sheet = {
    getLastColumn: () => headers.length,
    getLastRow: () => rows.length,
    appendRow: row => rows.push(row.slice()),
    deleteRow: row => rows.splice(row - 1, 1),
    getRange: (row, column, numRows, numColumns) => ({
      getValues: () => rows.slice(row - 1, row - 1 + numRows).map(r => r.slice(column - 1, column - 1 + numColumns)),
      setValues: values => {
        values.forEach((value, i) => value.forEach((cell, j) => { rows[row - 1 + i][column - 1 + j] = cell; }));
        return { setFontWeight: () => ({ setBackground: () => ({ setFontColor: () => ({}) }) }) };
      }
    }),
    setFrozenRows: () => {}
  };
  const ctx = {
    console, Date,
    Utilities: { formatDate: () => '2042-12-01 12:00:00', getUuid: () => 'abcdefgh-1234' },
    LockService: { getScriptLock: () => { counters.lock++; return { waitLock() {}, releaseLock() {} }; } },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: key => Object.prototype.hasOwnProperty.call(properties, key) ? properties[key] : null
    }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({
      getSheetByName: () => { counters.sheet++; return sheet; },
      insertSheet: () => { counters.sheet++; return sheet; }
    }) }
  };
  vm.createContext(ctx);
  vm.runInContext(gas, ctx);
  return { ctx, rows, counters };
}

function validData() {
  return { date: '2042-12-01', session: '晚上', zone: '2 樓', seat: '測試桌',
    name: '測試', phone: '0912345678', time: '18:00', people: '4人', price: '' };
}

function testGasWritePass() {
  const actions = [
    { action: 'create', data: validData() },
    { action: 'update', id: 'missing', data: validData() },
    { action: 'delete', id: 'missing' }
  ];
  for (const action of actions) {
    for (const writePass of [undefined, '', 'wrong-test-pass']) {
      const missingProperty = makeGasBackend();
      assert.throws(() => missingProperty.ctx.handle_({ ...action, writePass }), /寫入密碼/);
      assert.strictEqual(missingProperty.counters.sheet, 0, `${action.action} 屬性缺失前不得取得 sheet`);
      assert.strictEqual(missingProperty.counters.lock, 0, `${action.action} 屬性缺失前不得取得 lock`);

      const wrong = makeGasBackend({ API_WRITE_PASS: 'correct-test-pass' });
      assert.throws(() => wrong.ctx.handle_({ ...action, writePass }), /寫入密碼/);
      assert.strictEqual(wrong.counters.sheet, 0, `${action.action} 密碼錯誤前不得取得 sheet`);
      assert.strictEqual(wrong.counters.lock, 0, `${action.action} 密碼錯誤前不得取得 lock`);
    }
  }

  const backend = makeGasBackend({ API_WRITE_PASS: 'correct-test-pass' });
  const created = backend.ctx.handle_({ action: 'create', writePass: 'correct-test-pass', data: validData() });
  assert.strictEqual(created.ok, true);
  assert.strictEqual(backend.ctx.handle_({ action: 'update', writePass: 'correct-test-pass', id: created.id, data: validData() }).ok, true);
  assert.strictEqual(backend.ctx.handle_({ action: 'delete', writePass: 'correct-test-pass', id: created.id }).ok, true);
  assert.strictEqual(backend.ctx.handle_({ action: 'list', date: '2042-12-01' }).ok, true, '其他 action 應照常執行');
}

async function main() {
  const { context, requests } = makeContext({ promptValues: ['test-only-write-pass'] });
  await context.window.meicunApi({ action: 'list', date: '2042-12-01' });
  assert(!Object.hasOwn(requests[0].body, 'writePass'), 'list 不應帶 writePass');
  await context.window.meicunApi({ action: 'read', id: 'test-id' });
  assert(!Object.hasOwn(requests[1].body, 'writePass'), 'read 不應帶 writePass');
  await context.window.meicunApi({ action: 'create', data: { name: '測試' } });
  assert.strictEqual(requests[2].body.writePass, 'test-only-write-pass');
  await context.window.meicunApi({ action: 'update', id: 'test-id', data: { name: '測試' } });
  assert.strictEqual(requests[3].body.writePass, 'test-only-write-pass', '同頁面寫入應重用記憶密碼');
  assert(!config.includes('localStorage') && !config.includes('sessionStorage'), 'API 密碼不得使用瀏覽器 storage');

  const cancelled = makeContext({ promptValues: [null] });
  await assert.rejects(() => cancelled.context.window.meicunApi({ action: 'delete', id: 'test-id' }), /取消/);
  assert.strictEqual(cancelled.requests.length, 0, '取消輸入不得送出寫入請求');

  const retry = makeContext({
    promptValues: ['wrong-test-pass', 'new-test-pass'],
    responses: [{ ok: false, error: '寫入密碼錯誤' }, { ok: true, data: [] }]
  });
  await assert.rejects(() => retry.context.window.meicunApi({ action: 'delete', id: 'test-id' }), /寫入密碼錯誤/);
  await retry.context.window.meicunApi({ action: 'delete', id: 'test-id' });
  assert.strictEqual(retry.requests[0].body.writePass, 'wrong-test-pass');
  assert.strictEqual(retry.requests[1].body.writePass, 'new-test-pass', '密碼錯誤後應重新提示');

  testGasWritePass();
  console.log('通過：writePass 僅附於寫入、讀取不帶密碼、取消不送出、錯誤清除記憶；後端三種寫入 action 均先驗證密碼且使用虛擬試算表。');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
