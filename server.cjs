const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs/promises');
const { randomBytes, scryptSync, timingSafeEqual } = require('node:crypto');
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

function createApp({ dbPath = process.env.DB_PATH || path.join(__dirname, 'data', 'repetitor.sqlite') } = {}) {
  const store = openDatabase(dbPath), { db } = store;
  const assets = new Set(['index.html','login.html','app.js','initial-data.js','login.js','styles.css','login.css']);
  const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css' };
  const server = http.createServer(async (req, res) => {
    const json = (status, data) => { res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' }); res.end(JSON.stringify(data)); };
    try {
      const url = new URL(req.url, 'http://localhost');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (!url.pathname.startsWith('/api/')) {
        const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
        if (!['GET','HEAD'].includes(req.method) || !assets.has(file)) return json(404, { error:'Sahifa topilmadi.' });
        const content = await fs.readFile(path.join(__dirname, file));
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
      const token = req.headers.cookie?.split(';').map(s => s.trim()).find(s => s.startsWith('repetitorSession='))?.slice(17);
      const cookie = (value, age) => `repetitorSession=${value}; HttpOnly; SameSite=Strict; Path=/${age === undefined ? '' : '; Max-Age='+age}${req.socket.encrypted ? '; Secure' : ''}`;
      if (url.pathname === '/api/login' && req.method === 'POST') {
        const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
        const user = db.prepare('SELECT * FROM users WHERE username=?').get(username);
        if (typeof body.password !== 'string' || body.password.length > 1000 || !user || !timingSafeEqual(Buffer.from(user.password_hash,'hex'), scryptSync(body.password,user.salt,64))) reject(401, 'Login yoki parol noto‘g‘ri.');
        const newToken = randomBytes(32).toString('hex'), age = body.remember ? 30*86400 : 86400;
        db.prepare('DELETE FROM sessions WHERE expires<=? OR token=?').run(Date.now(), token || '');
        db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(newToken,username,Date.now()+age*1000);
        res.setHeader('Set-Cookie',cookie(newToken,body.remember ? age : undefined));
        return json(200,{ username,role:user.role,name:user.name });
      }
      const user = db.prepare('SELECT u.username,u.role,u.name FROM sessions s JOIN users u ON u.username=s.username WHERE s.token=? AND s.expires>?').get(token || '',Date.now());
      if (!user) reject(401, 'Tizimga qayta kiring.');
      if (url.pathname === '/api/session' && req.method === 'GET') return json(200,user);
      if (url.pathname === '/api/logout' && req.method === 'POST') {
        db.prepare('DELETE FROM sessions WHERE token=?').run(token);
        res.setHeader('Set-Cookie',cookie('',0)); return json(200,{ ok:true });
      }
      const snapshot = () => store.transaction(() => ({ state:visible(store.read(),user),revision:store.revision() }));
      if (url.pathname === '/api/state' && req.method === 'GET') return json(200,snapshot());
      if ((url.pathname === '/api/state' && req.method === 'PUT') || (url.pathname === '/api/import' && req.method === 'POST')) {
        if (!['admin','teacher'].includes(user.role)) reject(403, 'O‘zgartirishga ruxsat yo‘q.');
        const result = store.transaction(() => {
          const revision = store.revision(), current = store.read();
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
          store.write(merged);
          db.prepare('UPDATE metadata SET revision=revision+1 WHERE id=1').run();
          return { state:visible(merged,user), revision:revision+1 };
        });
        return json(200,result);
      }
      json(404,{ error:'So‘rov topilmadi.' });
    } catch (error) {
      if (!error.status) console.error(error);
      json(error.status || 500,{ error:error.status ? error.message : 'Bazaga murojaat bajarilmadi. Qayta urinib ko‘ring.' });
    }
  });
  server.on('close', () => db.close());
  return { server, store };
}
if (require.main === module) {
  const { server } = createApp();
  const port = Number(process.env.PORT || 3000), host = process.env.HOST || '127.0.0.1';
  server.listen(port,host,() => console.log(`Repetitor Markaz: http://${host}:${port}`));
  for (const signal of ['SIGINT','SIGTERM']) process.on(signal,() => server.close());
}
module.exports = { createApp, validate, visible };
