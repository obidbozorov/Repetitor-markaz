const { Pool } = require('pg');
const { randomBytes } = require('node:crypto');

// Tests run against real Postgres, each in its own temporary schema that is dropped afterwards.
const connectionString = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
const skip = connectionString ? false : 'TEST_DATABASE_URL yoki DATABASE_URL o‘rnatilmagan';

function testDatabase() {
  return { connectionString, schema: 'test_' + randomBytes(6).toString('hex') };
}
async function dropTestDatabase({ schema }) {
  if (!/^test_[0-9a-f]{12}$/.test(schema)) throw new Error('Faqat test sxemalarini o‘chirish mumkin.');
  const pool = new Pool({ connectionString, max: 1 });
  try { await pool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); } finally { await pool.end(); }
}
module.exports = { skip, testDatabase, dropTestDatabase };
