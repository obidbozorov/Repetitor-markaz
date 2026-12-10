// Google orqali kirish uchun foydalanuvchiga e-pochta bog‘lash.
// Foydalanish: npm run set-email -- admin ism@gmail.com     (bog‘lash)
//              npm run set-email -- admin --remove          (uzish)
const path = require('node:path');
const { openDatabase } = require('./database.cjs');

// Also works when started as `node set-email.cjs` (e.g. on the hosting server).
try { process.loadEnvFile(path.join(__dirname, '.env')); } catch {}

async function main() {
  const username = (process.argv[2] || '').trim().toLowerCase(), value = (process.argv[3] || '').trim();
  if (!username || !value) throw new Error('Foydalanish: npm run set-email -- admin ism@gmail.com  (yoki --remove)');
  const email = value === '--remove' ? null : value.toLowerCase();
  if (email !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('E-pochta manzili noto‘g‘ri.');
  const store = openDatabase();
  try {
    if (!await store.setEmail(username, email)) throw new Error(`"${username}" foydalanuvchisi topilmadi.`);
    console.log(email ? `"${username}" endi ${email} orqali Google bilan kira oladi.` : `"${username}" uchun Google orqali kirish o‘chirildi.`);
  } catch (error) {
    if (error.code === '23505') throw new Error('Bu e-pochta boshqa foydalanuvchiga bog‘langan.');
    throw error;
  } finally { await store.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
