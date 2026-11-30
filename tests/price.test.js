// 本機模擬測試：不連線、不修改正式試算表。
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const path = require('path');
const root = path.resolve(__dirname, '..');
const gas = fs.readFileSync(path.join(root, 'gas/Code.gs'), 'utf8');
const front = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const admin = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');

function backend() {
  const tables = [];
  const ctx = {
    console, Date,
    Utilities: {
      formatDate: () => '2042-12-01 12:00:00',
      getUuid: () => 'abcdefgh-1234'
    },
    LockService: {getScriptLock: () => ({waitLock(){}, releaseLock(){}})},
    PropertiesService: {getScriptProperties: () => ({getProperty: key => key === 'API_WRITE_PASS' ? 'test-only-write-pass' : ''})},
    SpreadsheetApp: {getActiveSpreadsheet: () => ({
      getSheetByName: () => sheet,
      insertSheet: () => { throw Error('unexpected insert'); }
    })}
  };
  const sheet = {
    getLastColumn: () => tables[0].length,
    getLastRow: () => tables.length,
    appendRow: r => tables.push(r.map(v => typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v)),
    deleteRow: n => tables.splice(n-1,1),
    getRange: (r,c,n,m) => ({
      getValues: () => tables.slice(r-1,r-1+n).map(row => row.slice(c-1,c-1+m)),
      setValues: vals => { for(let i=0;i<vals.length;i++) for(let j=0;j<vals[i].length;j++){const v=vals[i][j];tables[r-1+i][c-1+j]=typeof v==='string'&&v.startsWith("'")?v.slice(1):v;} return this; }
    })
  };
  vm.createContext(ctx); vm.runInContext(gas,ctx);
  tables.push(Array.from(ctx.FIELDS, f=>f.h));
  return {ctx,tables};
}

async function main() {
  const {ctx,tables} = backend();
  const base = {date:'2042-12-01', session:'晚上', zone:'2 樓', seat:'測試桌', name:'測試', phone:'0912345678', time:'18:00', people:'4人', price:''};
  for (const price of ['', 0, '0', '1200']) assert.doesNotThrow(()=>ctx.validate_({...base,price}));
  for (const key of ['date','seat','name','phone','time','people']) assert.throws(()=>ctx.validate_({...base,[key]:''}), /必填/);
  assert.throws(()=>ctx.validate_({...base,phone:'bad'}), /格式/);
  const created=ctx.handle_({action:'create',writePass:'test-only-write-pass',data:base});
  const priceCol=tables[0].indexOf('價格');
  assert.strictEqual(tables[1][priceCol], '');
  let read=ctx.handle_({action:'list',date:base.date,session:base.session});
  assert.strictEqual(read.data[0].price,'');
  ctx.handle_({action:'update',writePass:'test-only-write-pass',id:created.id,data:{...base,price:'1200'}});
  assert.strictEqual(tables[1][priceCol],'1200');
  ctx.handle_({action:'update',writePass:'test-only-write-pass',id:created.id,data:{...base,price:''}});
  assert.strictEqual(tables[1][priceCol],'');
  ctx.handle_({action:'update',writePass:'test-only-write-pass',id:created.id,data:{...base,price:0}});
  assert.strictEqual(tables[1][priceCol],0);
  assert.strictEqual(ctx.handle_({action:'list',date:base.date,session:base.session}).data[0].price,0);

  const elements={};
  function el(id){ return elements[id] ||= {value:'',textContent:'',innerHTML:'',style:{},disabled:false,children:[],dataset:{},classList:{add(){},remove(){},toggle(){}},appendChild(x){this.children.push(x)},focus(){}}; }
  const apiCalls=[];
  const context={console,Date,Set,setTimeout:()=>0,confirm:()=>false,
    document:{querySelector:s=>el(s),querySelectorAll:()=>[],createElement:()=>el('created'+Math.random())},
    MEICUN_SESSIONS:['晚上'],MEICUN_ZONES:[{zone:'2 樓',seats:['測試桌']}],
    meicunApi:async x=>{apiCalls.push(x);return {ok:true,data:[]}}};
  vm.createContext(context);
  const js=front.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
  vm.runInContext(js,context); await Promise.resolve();
  assert(!/\bid="f_price"[^>]*\brequired\b/.test(front));
  assert.strictEqual(context.priceText(''),'價格未填');
  assert.strictEqual(context.priceText(0),'$0');
  assert.strictEqual(context.priceText('1200'),'$1,200');
  Object.entries({'#date':'2042-12-01','#f_seat':'測試桌','#f_name':'測試','#f_phone':'0912345678','#f_time':'18:00','#f_people':'4人','#f_price':''}).forEach(([k,v])=>el(k).value=v);
  apiCalls.length=0; await el('#form').onsubmit({preventDefault(){}});
  assert(apiCalls.some(x=>x.action==='create' && x.data.price===''));
  vm.runInContext("editing={id:'abcdefgh'}",context);
  apiCalls.length=0; await el('#form').onsubmit({preventDefault(){}});
  assert(apiCalls.some(x=>x.action==='update' && x.data.price===''));
  apiCalls.length=0; el('#f_name').value=''; await el('#form').onsubmit({preventDefault(){}});
  assert(!apiCalls.some(x=>x.action==='create'||x.action==='update'));
  assert(el('#toast').textContent.includes('客戶名稱'));

  const adminFunction=admin.match(/function priceText\(v\)\{[^\n]+\}/)[0];
  const adminContext=vm.createContext({}); vm.runInContext(adminFunction,adminContext);
  assert.strictEqual(adminContext.priceText(''),'未填');
  assert.strictEqual(adminContext.priceText(0),'$0');
  assert.strictEqual(adminContext.priceText('1200'),'$1,200');
  console.log('通過：前後端空白價格、0 元、有金額、其他必填、建立及修改；模擬資料未連線。');
}
main().catch(e=>{console.error(e);process.exitCode=1});
