const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createApp } = require('../server.cjs');
const { skip, testDatabase, dropTestDatabase } = require('./db.cjs');

const clientId = 'test-client.apps.googleusercontent.com';
const listen = server => new Promise(resolve => server.listen(0,'127.0.0.1',() => resolve('http://127.0.0.1:'+server.address().port)));
const idToken = claims => ['{"alg":"none"}', JSON.stringify(claims), ''].map(part => Buffer.from(part).toString('base64url')).join('.');

// A stand-in for Google's token endpoint: each authorization code maps to the ID token claims it returns.
async function fakeGoogle(t) {
  const codes = new Map(), requests = [];
  const server = http.createServer(async (req, res) => {
    let body = ''; for await (const chunk of req) body += chunk;
    const form = new URLSearchParams(body); requests.push(form);
    const claims = codes.get(form.get('code'));
    res.writeHead(claims ? 200 : 400, { 'Content-Type':'application/json' });
    res.end(JSON.stringify(claims ? { id_token:idToken(claims) } : { error:'invalid_grant' }));
  });
  const base = await listen(server);
  t.after(() => new Promise(resolve => server.close(resolve)));
  return { tokenUrl:base+'/token', codes, requests };
}

async function fixture(t, google) {
  const database = testDatabase(), { server, store } = createApp({ ...database, google });
  const base = await listen(server);
  t.after(async () => { await new Promise(resolve => server.close(resolve)); await dropTestDatabase(database); });
  const get = (url, cookie) => fetch(base+url, { redirect:'manual', headers:cookie ? { Cookie:cookie } : {} });
  // Starts sign-in like the browser does and returns the state Google would echo back plus its cookie.
  async function start(query = '') {
    const response = await get('/api/auth/google'+query);
    assert.equal(response.status, 302);
    const location = new URL(response.headers.get('location'));
    return { location, state:location.searchParams.get('state'), cookie:response.headers.getSetCookie()[0].split(';')[0] };
  }
  return { base, store, get, start };
}
const errorOf = response => new URL(response.headers.get('location'), 'http://x').searchParams.get('error');

test('Google sign-in: linked accounts sign in, unknown ones become registration requests', { skip }, async t => {
  const google = await fakeGoogle(t);
  const f = await fixture(t, { clientId, clientSecret:'secret', publicUrl:'https://repetitor.example', authUrl:'https://accounts.example/auth', tokenUrl:google.tokenUrl });
  assert.deepEqual(await (await f.get('/api/auth/providers')).json(), { google:true });
  assert.equal(await f.store.setEmail('admin','Admin.Person@gmail.com'), true);

  const { location, state, cookie } = await f.start('?remember=1');
  assert.equal(location.origin+location.pathname, 'https://accounts.example/auth');
  assert.equal(location.searchParams.get('client_id'), clientId);
  assert.equal(location.searchParams.get('redirect_uri'), 'https://repetitor.example/api/auth/google/callback');
  const claims = { iss:'https://accounts.google.com', aud:clientId, exp:Date.now()/1000+300, email:'admin.person@gmail.com', email_verified:true };
  google.codes.set('good', claims);
  const done = await f.get(`/api/auth/google/callback?code=good&state=${state}`, cookie);
  assert.equal(done.status, 200);
  assert.match(await done.text(), /url=\/index\.html/);
  assert.equal(google.requests.at(-1).get('client_secret'), 'secret');
  assert.equal(google.requests.at(-1).get('redirect_uri'), 'https://repetitor.example/api/auth/google/callback');
  const session = done.headers.getSetCookie().find(c => c.startsWith('repetitorSession='));
  assert.match(session, /Max-Age=2592000/);
  const me = await (await f.get('/api/session', session.split(';')[0])).json();
  assert.equal(me.username, 'admin'); assert.equal(me.role, 'admin');

  // An unknown Google account files a pending registration request instead of signing in.
  google.codes.set('stranger', { ...claims, email:'Some.One@gmail.com', name:'Some  One' });
  google.codes.set('unverified', { ...claims, email_verified:false });
  google.codes.set('other-app', { ...claims, aud:'other.apps.googleusercontent.com' });
  for (const [code, error] of [['stranger','google_pending'], ['stranger','google_pending'], ['unverified','google_failed'], ['other-app','google_failed'], ['missing','google_failed']]) {
    const attempt = await f.start();
    const response = await f.get(`/api/auth/google/callback?code=${code}&state=${attempt.state}`, attempt.cookie);
    assert.equal(response.status, 302); assert.equal(errorOf(response), error, code);
    assert.ok(!response.headers.getSetCookie().some(c => c.startsWith('repetitorSession=')));
  }
  const attempt = await f.start();
  assert.equal(errorOf(await f.get(`/api/auth/google/callback?code=good&state=${attempt.state}x`, attempt.cookie)), 'google_state');
  assert.equal(errorOf(await f.get('/api/auth/google/callback?code=good&state='+attempt.state)), 'google_state');
  assert.equal(errorOf(await f.get(`/api/auth/google/callback?error=access_denied&state=${attempt.state}`, attempt.cookie)), 'google_cancelled');

  const request = await f.store.findUserByEmail('some.one@gmail.com');
  assert.deepEqual(request, { username:'some.one', role:'student', name:'Some One', status:'pending' });
  assert.equal((await f.store.listUsers()).filter(u => u.email === 'some.one@gmail.com').length, 1);
  // Once an administrator activates the request, the same Google account signs in.
  assert.equal(await f.store.updateUser('some.one', { name:'Some One', role:'parent', status:'active', email:'some.one@gmail.com' }), 'ok');
  const approved = await f.start();
  const signedIn = await f.get(`/api/auth/google/callback?code=stranger&state=${approved.state}`, approved.cookie);
  assert.equal(signedIn.status, 200);
  const cookie2 = signedIn.headers.getSetCookie().find(c => c.startsWith('repetitorSession=')).split(';')[0];
  assert.equal((await (await f.get('/api/session', cookie2)).json()).role, 'parent');
});

test('Google sign-in is hidden and refused when it is not configured', { skip }, async t => {
  const f = await fixture(t, { clientId:'', clientSecret:'' });
  assert.deepEqual(await (await f.get('/api/auth/providers')).json(), { google:false });
  const response = await f.get('/api/auth/google');
  assert.equal(response.status, 302); assert.equal(errorOf(response), 'google_off');
});
