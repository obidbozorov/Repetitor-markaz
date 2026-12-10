const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server.cjs');
const { skip, testDatabase, dropTestDatabase } = require('./db.cjs');

async function fixture(t) {
  const database = testDatabase(), { server, store } = createApp(database);
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const base = 'http://127.0.0.1:'+server.address().port;
  t.after(async () => { await new Promise(resolve => server.close(resolve)); await dropTestDatabase(database); });
  async function request(url, { cookie, method='GET', body }={}) {
    const response = await fetch(base+url,{ method, headers:{ 'Content-Type':'application/json', ...(cookie ? { Cookie:cookie } : {}) }, body:body === undefined ? undefined : JSON.stringify(body) });
    return { status:response.status, cookie:response.headers.get('set-cookie')?.split(';')[0], body:await response.json() };
  }
  const login = (username, password) => request('/api/login',{ method:'POST', body:{ username, password } });
  return { request, login, store };
}
const form = { name:'Yangi O‘quvchi', username:'yangi.oquvchi', password:'parol12345', role:'student' };

test('anyone can register; the account stays inactive until an administrator approves it', { skip }, async t => {
  const f = await fixture(t);
  for (const [change, status] of [[{ password:'short' },400], [{ username:'Bad Login!' },400], [{ role:'admin' },400], [{ name:'  ' },400]])
    assert.equal((await f.request('/api/register',{ method:'POST', body:{ ...form, ...change } })).status, status, JSON.stringify(change));
  assert.equal((await f.request('/api/register',{ method:'POST', body:form })).status, 201);
  assert.equal((await f.request('/api/register',{ method:'POST', body:{ ...form, name:'Boshqa Odam' } })).status, 409);
  assert.equal((await f.request('/api/register',{ method:'POST', body:{ ...form, username:'admin' } })).status, 409);

  const pending = await f.login(form.username, form.password);
  assert.equal(pending.status, 403); assert.match(pending.body.error, /tasdiqlanmagan/); assert.equal(pending.cookie, undefined);
  assert.equal((await f.login(form.username, 'wrong-password')).status, 401);

  const teacher = (await f.login('ustoz','ustoz123')).cookie;
  assert.equal((await f.request('/api/users',{ cookie:teacher })).status, 403);
  assert.equal((await f.request('/api/users',{ cookie:teacher, method:'PUT', body:{ username:form.username, name:'X Y Z', role:'admin', status:'active' } })).status, 403);

  const admin = (await f.login('admin','admin123')).cookie;
  const list = (await f.request('/api/users',{ cookie:admin })).body.users;
  assert.equal(list[0].username, form.username); assert.equal(list[0].status, 'pending'); assert.equal(list[0].role, 'student');
  assert.ok(!('password_hash' in list[0]) && !('salt' in list[0]));

  const approved = await f.request('/api/users',{ cookie:admin, method:'PUT', body:{ username:form.username, name:'Malika Karimova', role:'student', status:'active', email:'' } });
  assert.equal(approved.status, 200);
  const signedIn = await f.login(form.username, form.password);
  assert.equal(signedIn.status, 200); assert.equal(signedIn.body.role, 'student');
  // The approved name decides which records the account sees.
  const own = (await f.request('/api/state',{ cookie:signedIn.cookie })).body.state;
  assert.equal(own.students.length, 1); assert.equal(own.students[0].name, 'Malika Karimova');

  // Moving an account back to pending signs it out at once.
  await f.request('/api/users',{ cookie:admin, method:'PUT', body:{ username:form.username, name:'Malika Karimova', role:'student', status:'pending' } });
  assert.equal((await f.request('/api/session',{ cookie:signedIn.cookie })).status, 401);
});

test('administrators manage accounts but cannot lock themselves out', { skip }, async t => {
  const f = await fixture(t);
  const admin = (await f.login('admin','admin123')).cookie;
  const put = body => f.request('/api/users',{ cookie:admin, method:'PUT', body });
  assert.equal((await put({ username:'admin', name:'Aziza Karimova', role:'teacher', status:'active' })).status, 400);
  assert.equal((await put({ username:'admin', name:'Aziza Karimova', role:'admin', status:'pending' })).status, 400);
  assert.equal((await f.request('/api/users/delete',{ cookie:admin, method:'POST', body:{ username:'admin' } })).status, 400);
  assert.equal((await put({ username:'nobody', name:'Hech Kim', role:'student', status:'active' })).status, 404);
  assert.equal((await put({ username:'ustoz', name:'Sardor Qodirov', role:'teacher', status:'active', email:'not-an-email' })).status, 400);

  assert.equal((await put({ username:'ustoz', name:'Sardor Qodirov', role:'teacher', status:'active', email:'Ustoz@Gmail.com' })).status, 200);
  assert.equal((await put({ username:'otaona', name:'Dilnoza Karimova', role:'parent', status:'active', email:'ustoz@gmail.com' })).status, 409);
  assert.equal((await f.store.findUserByEmail('ustoz@gmail.com')).username, 'ustoz');

  const teacher = (await f.login('ustoz','ustoz123')).cookie;
  const removed = await f.request('/api/users/delete',{ cookie:admin, method:'POST', body:{ username:'ustoz' } });
  assert.equal(removed.status, 200); assert.ok(!removed.body.users.some(u => u.username === 'ustoz'));
  assert.equal((await f.request('/api/session',{ cookie:teacher })).status, 401);
  assert.equal((await f.login('ustoz','ustoz123')).status, 401);
});
