// 本機模擬測試：只使用測試用假字串，不連線、不修改正式試算表。
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const path = require('path');

const gas = fs.readFileSync(path.join(__dirname, '..', 'gas/Code.gs'), 'utf8');

function backend(initialProperties, initialHeaders) {
  const properties = Object.assign({}, initialProperties);
  const headers = (initialHeaders || ['既有欄位']).slice();
  const sheet = {
    getLastColumn: () => headers.length,
    getLastRow: () => 1,
    getRange: (row, column, numRows, numColumns) => ({
      getValues: () => [headers.slice(column - 1, column - 1 + numColumns)],
      setValues: values => {
        if (row === 1) {
          headers.splice(0, headers.length, ...values[0]);
        }
        return {
          setFontWeight: () => ({
            setBackground: () => ({ setFontColor: () => ({}) })
          })
        };
      },
      setFontWeight: () => ({
        setBackground: () => ({ setFontColor: () => ({}) })
      })
    }),
    setFrozenRows: () => {}
  };
  const ctx = {
    console,
    Date,
    Utilities: {},
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: () => sheet,
        insertSheet: () => sheet
      })
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: key => Object.prototype.hasOwnProperty.call(properties, key) ? properties[key] : null,
        setProperty: (key, value) => { properties[key] = String(value); }
      })
    }
  };
  vm.createContext(ctx);
  vm.runInContext(gas, ctx);
  return { ctx, properties, headers };
}

function main() {
  const configured = backend({ ADMIN_PASS: 'test-only-admin-pass', CUSTOM_SETTING: 'keep-me' });
  assert.doesNotThrow(() => configured.ctx.checkAdmin_('test-only-admin-pass'));
  assert.throws(() => configured.ctx.checkAdmin_('wrong-test-pass'), /後台密碼錯誤/);

  for (const pass of [undefined, null, '']) {
    assert.throws(() => configured.ctx.checkAdmin_(pass), /後台密碼錯誤/);
  }

  for (const value of [undefined, null, '']) {
    const missing = backend(value === undefined ? {} : { ADMIN_PASS: value });
    assert.throws(() => missing.ctx.checkAdmin_('test-only-admin-pass'), /請先設定 ADMIN_PASS/);
    assert.throws(() => missing.ctx.setup(), /請先設定 ADMIN_PASS/);
  }

  const existing = backend({
    ADMIN_PASS: 'test-only-admin-pass',
    CUSTOM_SETTING: 'keep-me',
    NOTIFY_EMAIL: 'existing@example.test'
  }, ['既有欄位']);
  assert.doesNotThrow(() => existing.ctx.setup());
  assert.strictEqual(existing.properties.ADMIN_PASS, 'test-only-admin-pass');
  assert.strictEqual(existing.properties.CUSTOM_SETTING, 'keep-me');
  assert.strictEqual(existing.properties.NOTIFY_EMAIL, 'existing@example.test');
  assert(existing.headers.includes('既有欄位'));
  assert(existing.headers.includes('ID'));

  console.log('通過：checkAdmin_ 正確、錯誤、缺少與空值；setup 保留既有屬性並在缺少 ADMIN_PASS 時報錯。');
}

try {
  main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
