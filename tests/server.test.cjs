const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../server.cjs');

async function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(),'repetitor-api-'));
  const dbPath = path.join(directory,'test.sqlite');
  let app, base;
  async function start() {
    app = createApp({ dbPath });
    await new Promise(resolve => app.server.listen(0,'127.0.0.1',resolve));
    base = 'http://127.0.0.1:'+app.server.address().port;
  }
  async function stop() { await new Promise(resolve => app.server.close(resolve)); }
  await start();
  t.after(async () => { await stop(); fs.rmSync(directory,{ recursive:true,force:true }); });
  async function request(url, { cookie, method='GET', body, origin }={}) {
    const response = await fetch(base+url,{ method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...(origin?{Origin:origin}:{})},body:body===undefined?undefined:JSON.stringify(body) });
    return { status:response.status, cookie:response.headers.get('set-cookie')?.split(';')[0], body:await response.json() };
  }
  async function login(username='admin') {
    const response = await request('/api/login',{method:'POST',body:{username,password:username+'123',remember:true}});
    assert.equal(response.status,200);return response.cookie;
  }
  return {request,login,dbPath,get store(){return app.store;},restart:async()=>{await stop();await start();}};
}

test('SQLite persists across restart, including sessions; conflicting and invalid writes roll back',async t => {
  const f=await fixture(t), cookie=await f.login();
  const original=(await f.request('/api/state',{cookie})).body;
  const update=structuredClone(original);update.state.groups[0].room='999';
  assert.equal((await f.request('/api/state',{cookie,method:'PUT',body:update})).status,200);
  assert.equal((await f.request('/api/state',{cookie,method:'PUT',body:original})).status,409);
  const invalid=structuredClone(update);invalid.revision=1;invalid.state.students[0].groupId='missing';
  assert.equal((await f.request('/api/state',{cookie,method:'PUT',body:invalid})).status,400);
  const after=(await f.request('/api/state',{cookie})).body;
  assert.equal(after.revision,1);assert.equal(after.state.groups[0].room,'999');
  assert.equal(after.state.students[0].groupId,original.state.students[0].groupId);
  await f.restart();
  assert.deepEqual((await f.request('/api/state',{cookie})).body,after);
  assert.equal(fs.readFileSync(f.dbPath).subarray(0,16).toString(),'SQLite format 3\0');
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM groups').get().n,6);
});

test('API enforces login, roles, scopes, logout and protects private files',async t => {
  const f=await fixture(t);
  assert.equal((await f.request('/api/state')).status,401);
  assert.equal((await f.request('/api/login',{method:'POST',body:{username:'admin',password:'wrong'}})).status,401);
  for(const file of ['/data/repetitor.sqlite','/server.cjs','/database.cjs','/.git/config'])assert.equal((await f.request(file)).status,404);
  const admin=await f.login(), teacher=await f.login('ustoz'), student=await f.login('oquvchi'), parent=await f.login('otaona');
  const full=(await f.request('/api/state',{cookie:admin})).body;
  const pupil=(await f.request('/api/state',{cookie:student})).body;
  assert.equal(pupil.state.students.length,1);assert.equal(pupil.state.students[0].name,'Malika Karimova');assert.deepEqual(pupil.state.payments,[]);
  assert.equal((await f.request('/api/state',{cookie:student,method:'PUT',body:pupil})).status,403);
  const family=(await f.request('/api/state',{cookie:parent})).body;
  assert.ok(family.state.payments.every(p=>p.studentId==='student-0'));
  const own=(await f.request('/api/state',{cookie:teacher})).body;
  own.state.students[0].name='Tampered';
  assert.equal((await f.request('/api/state',{cookie:teacher,method:'PUT',body:own})).status,403);
  const injected=(await f.request('/api/state',{cookie:teacher})).body;
  injected.state.attendance.push({studentId:'student-0',groupId:'group-0',date:'2026-11-30',time:'14:00',status:'present'});
  assert.equal((await f.request('/api/state',{cookie:teacher,method:'PUT',body:injected})).status,403);
  assert.equal((await f.request('/api/state',{cookie:admin,method:'PUT',origin:'https://other.example',body:full})).status,403);
  assert.equal((await f.request('/api/logout',{cookie:admin,method:'POST',body:{}})).status,200);
  assert.equal((await f.request('/api/state',{cookie:admin})).status,401);
});

test('migration imports all collections once, preserves source data, and teacher saves preserve other groups',async t => {
  const f=await fixture(t), admin=await f.login(), teacher=await f.login('ustoz');
  const initial=(await f.request('/api/state',{cookie:admin})).body;
  initial.state.students[0].name='Imported student';
  initial.state.grades.push({studentId:'student-0',groupId:'group-0',date:'2026-11-30',time:'14:00',value:5,note:'Old grade'});
  assert.equal((await f.request('/api/import',{cookie:admin,method:'POST',body:initial})).status,200);
  const own=(await f.request('/api/state',{cookie:teacher})).body;
  own.state.grades.push({studentId:'student-1',groupId:'group-1',date:'2026-11-30',time:'16:00',value:4,note:'New grade'});
  assert.equal((await f.request('/api/state',{cookie:teacher,method:'PUT',body:own})).status,200);
  const current=(await f.request('/api/state',{cookie:admin})).body;
  assert.equal(current.state.grades.length,2);assert.equal(current.state.students[0].name,'Imported student');
  assert.equal((await f.request('/api/import',{cookie:admin,method:'POST',body:current})).status,409);
  assert.deepEqual((await f.request('/api/state',{cookie:admin})).body,current);
});
