const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs/promises');
const { createHash, randomBytes, scryptSync, timingSafeEqual } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { openDatabase, collections } = require('./database.cjs');

function reject(status, message) { throw Object.assign(new Error(message), { status }); }
function visible(state, user) {
  if (user.role === 'admin') return state;
  const students = state.students.filter(s => user.role === 'student' ? s.name === user.name : user.role === 'parent' ? s.parent === user.name : state.groups.some(g => g.id === s.groupId && g.teacher === user.name));
  const groups = state.groups.filter(g => user.role === 'teacher' ? g.teacher === user.name : students.some(s => s.groupId === g.id));
  const studentIds = new Set(students.map(s => s.id)), groupIds = new Set(groups.map(g => g.id));
  return { students, groups,
    attendance: state.attendance.filter(r => studentIds.has(r.studentId) && (user.role !== 'teacher' || groupIds.has(r.groupId))),
    grades: state.grades.filter(r => studentIds.has(r.studentId) && (user.role !== 'teacher' || groupIds.has(r.groupId))),
    homework: state.homework.filter(r => groupIds.has(r.groupId)),
    payments: user.role === 'parent' ? state.payments.filter(r => studentIds.has(r.studentId)) : []
  };
}
function validate(state) {
  const check = value => { if (!value) reject(400, 'Ma’lumotlar noto‘g‘ri yoki to‘liq emas.'); };
  check(state && collections.every(k => Array.isArray(state[k]) && state[k].length <= 100000));
  const text = v => typeof v === 'string' && v.trim().length > 0 && v.length <= 3000;
  const positive = v => Number.isSafeInteger(v) && v > 0;
  const date = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
  const time = v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  const unique = (rows, key) => check(new Set(rows.map(key)).size === rows.length);
  for (const key of collections) check(state[key].every(r => r && typeof r === 'object' && !Array.isArray(r)));
  for (const key of ['groups','students','homework','payments']) {
    check(state[key].every(r => text(r.id))); unique(state[key], r => r.id);
  }
  for (const g of state.groups) check(text(g.name) && text(g.teacher) && positive(g.capacity) && positive(g.fee) && text(g.room) && time(g.start) && Array.isArray(g.days) && g.days.length && g.days.every(d => ['Du','Sesh','Chor','Pay','Jum','Shan','Yak'].includes(d)));
  unique(state.groups, g => g.name.trim().toLowerCase());
  const groupIds = new Set(state.groups.map(g => g.id)), studentIds = new Set(state.students.map(s => s.id));
  for (const s of state.students) check(text(s.name) && typeof s.phone === 'string' && typeof s.parent === 'string' && (s.groupId === '' || groupIds.has(s.groupId)) && positive(s.fee) && date(s.dueDate));
  for (const g of state.groups) check(state.students.filter(s => s.groupId === g.id).length <= g.capacity);
  for (const key of ['attendance','grades']) {
    unique(state[key], r => JSON.stringify([r.studentId,r.groupId,r.date,r.time]));
    for (const r of state[key]) {
      check(studentIds.has(r.studentId) && groupIds.has(r.groupId) && date(r.date) && time(r.time));
      check(key === 'attendance' ? ['present','absent'].includes(r.status) : Number.isInteger(r.value) && r.value >= 1 && r.value <= 5 && text(r.note));
    }
  }
  for (const h of state.homework) check(groupIds.has(h.groupId) && text(h.text) && text(h.teacher) && date(h.dueDate) && typeof h.created === 'string' && Number.isFinite(Date.parse(h.created)));
  for (const p of state.payments) check(studentIds.has(p.studentId) && positive(p.amount) && date(p.date) && /^\d{4}-(0[1-9]|1[0-2])$/.test(p.month) && typeof p.note === 'string');
}

const assets = ['index.html','login.html','app.js','initial-data.js','login.js','styles.css','login.css','register.html','register.js'];
// The hosting's nginx caches .css/.js for 30 days regardless of our headers, so pages link to them as
// "file.css?v=<content hash>": a changed file gets a new URL and is never served stale.
let versions;
function versionedHtml(html) {
  versions ??= Object.fromEntries(assets.filter(file => !file.endsWith('.html')).map(file =>
    [file, createHash('sha256').update(require('node:fs').readFileSync(path.join(__dirname, file))).digest('hex').slice(0,10)]));
  return html.replace(/(href|src)="([\w.-]+\.(?:css|js))(?:\?v=[^"]*)?"/g, (match, attribute, file) => versions[file] ? `${attribute}="${file}?v=${versions[file]}"` : match);
}
const roles = ['admin','teacher','student','parent'];
// Cap on unanswered registration requests, so the table cannot be flooded.
const maxPending = 200;
const cleanName = value => typeof value === 'string' ? value.trim().replace(/\s+/g,' ') : '';
const cleanEmail = value => typeof value === 'string' && value.trim() ? value.trim().toLowerCase() : null;
// Checks a user record sent by the registration form or the administrator; returns the cleaned fields.
function checkUser(body, { admin }) {
  const name = cleanName(body.name), email = cleanEmail(body.email);
  if (name.length < 3 || name.length > 100) reject(400, 'Ism familiyani to‘liq kiriting (3–100 belgi).');
  if (!(admin ? roles : ['teacher','student','parent']).includes(body.role)) reject(400, 'Rolni tanlang.');
  if (admin && !['active','pending'].includes(body.status)) reject(400, 'Holatni tanlang.');
  if (email !== null && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) reject(400, 'E-pochta manzili noto‘g‘ri.');
  return { name, role:body.role, status:body.status, email };
}

// The request handler is shared by the local server (createApp) and the Vercel function (api/index.js).
// google: optional overrides (tests); by default GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and PUBLIC_URL are read from the environment.
function createHandler(store, { google = {} } = {}) {
  const g = {
    clientId: google.clientId ?? process.env.GOOGLE_CLIENT_ID,
    clientSecret: google.clientSecret ?? process.env.GOOGLE_CLIENT_SECRET,
    publicUrl: google.publicUrl ?? process.env.PUBLIC_URL,
    authUrl: google.authUrl || 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: google.tokenUrl || 'https://oauth2.googleapis.com/token'
  };
  const files = new Set(assets);
  const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css' };
  return async (req, res) => {
    const json = (status, data) => { res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' }); res.end(JSON.stringify(data)); };
    try {
      const url = new URL(req.url, 'http://localhost');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (!url.pathname.startsWith('/api/')) {
        const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
        if (!['GET','HEAD'].includes(req.method) || !files.has(file)) return json(404, { error:'Sahifa topilmadi.' });
        let content = await fs.readFile(path.join(__dirname, file));
        if (file.endsWith('.html')) content = versionedHtml(content.toString());
        res.writeHead(200, { 'Content-Type':types[path.extname(file)]+'; charset=utf-8', 'Cache-Control':'no-cache' });
        return res.end(req.method === 'HEAD' ? undefined : content);
      }
      let body;
      if (['POST','PUT'].includes(req.method)) {
        if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}` && req.headers.origin !== `https://${req.headers.host}`) reject(403, 'So‘rov manbasiga ruxsat yo‘q.');
        if (!req.headers['content-type']?.startsWith('application/json')) reject(415, 'JSON yuboring.');
        let size = 0; const chunks = [];
        for await (const chunk of req) { size += chunk.length; if (size > 10*1024*1024) reject(413, 'Ma’lumot hajmi juda katta.'); chunks.push(chunk); }
        try { body = JSON.parse(Buffer.concat(chunks).toString()); } catch { reject(400, 'JSON noto‘g‘ri.'); }
        if (!body || typeof body !== 'object' || Array.isArray(body)) reject(400, 'JSON obyekt yuboring.');
      }
      const cookieValue = name => req.headers.cookie?.split(';').map(s => s.trim()).find(s => s.startsWith(name+'='))?.slice(name.length+1);
      const token = cookieValue('repetitorSession');
      const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https';
      const cookie = (value, age) => `repetitorSession=${value}; HttpOnly; SameSite=Strict; Path=/${age === undefined ? '' : '; Max-Age='+age}${secure ? '; Secure' : ''}`;
      if (url.pathname === '/api/auth/providers' && req.method === 'GET') return json(200,{ google:!!(g.clientId && g.clientSecret) });
      if (url.pathname.startsWith('/api/auth/google') && req.method === 'GET') {
        // Google sign-in (OAuth authorization code flow). Only users whose e-mail an administrator linked can sign in.
        const stateCookie = (value, age) => `googleState=${value}; HttpOnly; SameSite=Lax; Path=/api/auth/google; Max-Age=${age}${secure ? '; Secure' : ''}`;
        const back = code => { res.writeHead(302,{ Location:'/login.html?error='+code, 'Cache-Control':'no-store', 'Set-Cookie':stateCookie('',0) }); res.end(); };
        if (!g.clientId || !g.clientSecret) return back('google_off');
        const redirectUri = (g.publicUrl || `${secure ? 'https' : 'http'}://${req.headers.host}`).replace(/\/$/,'') + '/api/auth/google/callback';
        if (url.pathname === '/api/auth/google') {
          const state = randomBytes(24).toString('hex') + (url.searchParams.get('remember') === '1' ? '.r' : '');
          const query = new URLSearchParams({ client_id:g.clientId, redirect_uri:redirectUri, response_type:'code', scope:'openid email profile', state, prompt:'select_account' });
          res.writeHead(302,{ Location:g.authUrl+'?'+query, 'Cache-Control':'no-store', 'Set-Cookie':stateCookie(state,600) });
          return res.end();
        }
        if (url.pathname === '/api/auth/google/callback') {
          if (url.searchParams.get('error')) return back('google_cancelled');
          const state = url.searchParams.get('state') || '', expected = cookieValue('googleState') || '';
          if (!expected || state.length !== expected.length || !timingSafeEqual(Buffer.from(state), Buffer.from(expected))) return back('google_state');
          const response = await fetch(g.tokenUrl,{ method:'POST', headers:{ 'Content-Type':'application/x-www-form-urlencoded' },
            body:new URLSearchParams({ code:url.searchParams.get('code') || '', client_id:g.clientId, client_secret:g.clientSecret, redirect_uri:redirectUri, grant_type:'authorization_code' }) }).catch(() => null);
          const tokens = await response?.json().catch(() => ({})) || {};
          // The ID token comes straight from Google's token endpoint over TLS, so its claims can be read without checking the signature.
          let claims = {};
          try { claims = JSON.parse(Buffer.from(String(tokens.id_token).split('.')[1],'base64url').toString()); } catch {}
          if (!response?.ok || claims.aud !== g.clientId || !['accounts.google.com','https://accounts.google.com'].includes(claims.iss) || !(claims.exp*1000 > Date.now()) || claims.email_verified !== true || typeof claims.email !== 'string') return back('google_failed');
          const account = await store.findUserByEmail(claims.email);
          if (!account) {
            // Unknown Google account: file a registration request for the administrator to approve.
            if (await store.countPending() >= maxPending) return back('google_busy');
            let base = claims.email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g,'').slice(0,24);
            if (base.length < 3) base += 'user';
            const name = cleanName(claims.name).slice(0,100) || claims.email;
            let created = false;
            for (let i = 0; i < 5 && !created; i++) created = await store.createUser({ username:i ? `${base}-${randomBytes(2).toString('hex')}` : base, name, role:'student', status:'pending', email:claims.email.toLowerCase() });
            return back(created ? 'google_pending' : 'google_failed');
          }
          if (account.status !== 'active') return back('google_pending');
          const remember = state.endsWith('.r'), newToken = randomBytes(32).toString('hex'), age = remember ? 30*86400 : 86400;
          await store.createSession(newToken,account.username,Date.now()+age*1000,token || '');
          // An HTML hop (not a redirect) so the next page load is a same-site navigation and the Strict session cookie is sent.
          res.writeHead(200,{ 'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-store', 'Set-Cookie':[stateCookie('',0), cookie(newToken,remember ? age : undefined)] });
          return res.end('<!DOCTYPE html><html lang="uz"><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/index.html"><title>Kirish…</title><a href="/index.html">Davom etish</a></html>');
        }
      }
      if (url.pathname === '/api/register' && req.method === 'POST') {
        // Anyone may ask for an account; it stays inactive until an administrator approves it and sets the role.
        const { name, role } = checkUser(body, { admin:false });
        const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
        if (!/^[a-z0-9._-]{3,32}$/.test(username)) reject(400, 'Login 3–32 belgidan iborat bo‘lsin: lotin harflari, raqamlar, nuqta, chiziqcha.');
        if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 1000) reject(400, 'Parol kamida 8 belgidan iborat bo‘lsin.');
        if (await store.countPending() >= maxPending) reject(429, 'Hozir ko‘rib chiqilmagan so‘rovlar juda ko‘p. Keyinroq urinib ko‘ring.');
        if (!await store.createUser({ username, name, role, status:'pending', password:body.password })) reject(409, 'Bu login band. Boshqasini tanlang.');
        return json(201,{ ok:true });
      }
      if (url.pathname === '/api/login' && req.method === 'POST') {
        const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
        const user = await store.findUser(username);
        if (typeof body.password !== 'string' || body.password.length > 1000 || !user?.password_hash || !timingSafeEqual(Buffer.from(user.password_hash,'hex'), scryptSync(body.password,user.salt,64))) reject(401, 'Login yoki parol noto‘g‘ri.');
        if (user.status !== 'active') reject(403, 'Hisobingiz hali administrator tomonidan tasdiqlanmagan.');
        const newToken = randomBytes(32).toString('hex'), age = body.remember ? 30*86400 : 86400;
        await store.createSession(newToken,username,Date.now()+age*1000,token || '');
        res.setHeader('Set-Cookie',cookie(newToken,body.remember ? age : undefined));
        return json(200,{ username,role:user.role,name:user.name });
      }
      const user = await store.sessionUser(token || '');
      if (!user) reject(401, 'Tizimga qayta kiring.');
      if (url.pathname === '/api/session' && req.method === 'GET') return json(200,user);
      if (url.pathname === '/api/users' || url.pathname === '/api/users/delete') {
        // Account management, administrators only. An administrator cannot lock themselves out.
        if (user.role !== 'admin') reject(403, 'Bu bo‘lim faqat administrator uchun.');
        const username = typeof body?.username === 'string' ? body.username : '';
        if (url.pathname === '/api/users' && req.method === 'GET') return json(200,{ users:await store.listUsers() });
        if (url.pathname === '/api/users' && req.method === 'PUT') {
          const fields = checkUser(body, { admin:true });
          if (username === user.username && (fields.role !== 'admin' || fields.status !== 'active')) reject(400, 'O‘z rolingiz yoki holatingizni o‘zgartira olmaysiz.');
          const result = await store.updateUser(username, fields);
          if (result === 'missing') reject(404, 'Foydalanuvchi topilmadi.');
          if (result === 'email_taken') reject(409, 'Bu e-pochta boshqa foydalanuvchiga bog‘langan.');
          return json(200,{ users:await store.listUsers() });
        }
        if (url.pathname === '/api/users/delete' && req.method === 'POST') {
          if (username === user.username) reject(400, 'O‘zingizni o‘chira olmaysiz.');
          if (!await store.deleteUser(username)) reject(404, 'Foydalanuvchi topilmadi.');
          return json(200,{ users:await store.listUsers() });
        }
      }
      if (url.pathname === '/api/logout' && req.method === 'POST') {
        await store.deleteSession(token);
        res.setHeader('Set-Cookie',cookie('',0)); return json(200,{ ok:true });
      }
      if (url.pathname === '/api/state' && req.method === 'GET') {
        const { state, revision } = await store.snapshot();
        return json(200,{ state:visible(state,user),revision });
      }
      if ((url.pathname === '/api/state' && req.method === 'PUT') || (url.pathname === '/api/import' && req.method === 'POST')) {
        if (!['admin','teacher'].includes(user.role)) reject(403, 'O‘zgartirishga ruxsat yo‘q.');
        const result = await store.update((current, revision) => {
          if (body.revision !== revision) reject(409, 'Ma’lumotlar boshqa oynada o‘zgardi. Sahifani yangilab, qayta urinib ko‘ring.');
          const importing = url.pathname === '/api/import';
          if (importing && (user.role !== 'admin' || revision !== 0)) reject(409, 'Avvalgi ma’lumotlarni faqat yangi bazaga administrator ko‘chirishi mumkin.');
          const next = body.state;
          if (!next || !collections.every(k => Array.isArray(next[k]))) reject(400, 'Ma’lumotlar to‘liq emas.');
          const view = visible(current,user);
          let merged;
          if (importing) merged = next;
          else {
            const allowed = user.role === 'admin' ? ['groups','students','payments'] : ['attendance','grades','homework'];
            for (const key of collections.filter(k => !allowed.includes(k))) if (!isDeepStrictEqual(view[key],next[key])) reject(403, 'Bu ma’lumotlarni o‘zgartirishga ruxsat yo‘q.');
            merged = { ...current };
            for (const key of allowed) {
              if (user.role === 'admin') merged[key] = next[key];
              else {
                const groupIds = new Set(view.groups.map(g => g.id));
                if (next[key].some(r => !r || !groupIds.has(r.groupId) || (key === 'homework' ? r.teacher !== user.name : !view.students.some(s => s.id === r.studentId)))) reject(403, 'Faqat o‘z guruhingiz ma’lumotlarini kiriting.');
                merged[key] = [...current[key].filter(r => !view[key].includes(r)), ...next[key]];
              }
            }
          }
          validate(merged);
          return merged;
        });
        return json(200,{ state:visible(result.state,user), revision:result.revision });
      }
      json(404,{ error:'So‘rov topilmadi.' });
    } catch (error) {
      if (!error.status) console.error(error);
      json(error.status || 500,{ error:error.status ? error.message : 'Bazaga murojaat bajarilmadi. Qayta urinib ko‘ring.' });
    }
  };
}
function createApp(options = {}) {
  const store = openDatabase(options);
  const server = http.createServer(createHandler(store, options));
  server.on('close', () => store.close().catch(() => {}));
  return { server, store };
}
// Started directly (npm start) or by Phusion Passenger on cPanel hosting.
if (require.main === module || typeof PhusionPassenger !== 'undefined' || process.env.PASSENGER_APP_ENV) {
  // Passenger does not use npm scripts: read .env from the app folder (existing variables win).
  try { process.loadEnvFile(path.join(__dirname, '.env')); } catch {}
  const { server } = createApp();
  const port = Number(process.env.PORT || 3000), host = process.env.HOST || '127.0.0.1';
  server.listen(port,host,() => console.log(`Repetitor Markaz: http://${host}:${port}`));
  for (const signal of ['SIGINT','SIGTERM']) process.on(signal,() => server.close());
}
module.exports = { createApp, createHandler, assets, versionedHtml, validate, visible };
