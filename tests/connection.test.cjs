const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

function page(t, name, fetch) {
  const root = path.join(__dirname,'..');
  const dom = new JSDOM(fs.readFileSync(path.join(root,name+'.html'),'utf8'), {
    url:'http://localhost:5500/',runScripts:'outside-only'
  });
  t.after(()=>dom.window.close());
  dom.window.fetch=fetch;
  dom.window.eval(fs.readFileSync(path.join(root,name==='index'?'app.js':'login.js'),'utf8'));
  return dom.window;
}
const staticServer = async () => ({
  ok:false,status:404,json:async()=>JSON.parse('The page cannot be found')
});

test('static preview shows actionable startup guidance instead of a JSON parse error',async t=>{
  const w=page(t,'index',staticServer);
  await w.appReady;
  const message=w.document.querySelector('[role="alert"]').textContent;
  assert.match(message,/API serveri ishlamayapti/);
  assert.match(message,/npm start/);
  assert.doesNotMatch(message,/Unexpected token|not valid JSON/);
  assert.equal(w.document.querySelector('main a').href,'http://localhost:3000/');
});

test('unreachable server shows connection and startup guidance',async t=>{
  const w=page(t,'index',async()=>{throw new TypeError('Failed to fetch');});
  await w.appReady;
  assert.match(w.document.querySelector('[role="alert"]').textContent,/Server bilan aloqa yo‘q.*npm start/);
});

test('login from a static preview reports missing API and allows retry',async t=>{
  const w=page(t,'login',staticServer),d=w.document;
  d.querySelector('#username').value='admin';
  d.querySelector('#password').value='admin123';
  d.querySelector('#loginForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(d.querySelector('#formError').textContent,/API serveri ishlamayapti.*localhost:3000/);
  assert.equal(d.querySelector('#submitBtn').disabled,false);
  assert.equal(d.querySelector('#formError').classList.contains('hidden'),false);
});
