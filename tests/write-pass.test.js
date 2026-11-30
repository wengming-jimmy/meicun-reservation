// 本機模擬測試：只使用測試用假字串，不連線、不修改正式試算表。
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const path = require('path');

const root = path.resolve(__dirname, '..');
const config = fs.readFileSync(path.join(root, 'config.js'), 'utf8');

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

async function main() {
  const { context, requests } = makeContext({ promptValues: ['test-only-write-pass'] });
  await context.window.meicunApi({ action: 'list', date: '2026-12-01' });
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

  console.log('通過：writePass 僅附於寫入、讀取不帶密碼、取消不送出、錯誤清除記憶且不使用 storage。');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
