// Foydalanish: npm run set-password -- admin
// Yangi parol klaviaturadan so‘raladi (buyruqlar tarixida qolmasligi uchun argument sifatida berilmaydi).
const readline = require('node:readline/promises');
const path = require('node:path');
const { openDatabase } = require('./database.cjs');

// Also works when started as `node set-password.cjs` (e.g. on the hosting server).
try { process.loadEnvFile(path.join(__dirname, '.env')); } catch {}

async function main() {
  const username = (process.argv[2] || '').trim().toLowerCase();
  if (!username) throw new Error('Foydalanuvchi nomini kiriting: npm run set-password -- admin');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const password = await rl.question(`"${username}" uchun yangi parol (kamida 8 belgi): `);
  rl.close();
  if (password.length < 8 || password.length > 1000) throw new Error('Parol 8 belgidan qisqa bo‘lmasin.');
  const store = openDatabase();
  try {
    if (!await store.setPassword(username, password)) throw new Error(`"${username}" foydalanuvchisi topilmadi.`);
    console.log(`"${username}" paroli o‘zgartirildi. Uning barcha sessiyalari yopildi.`);
  } finally { await store.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
