const { Pool } = require('pg');
const { randomBytes, scryptSync } = require('node:crypto');
const initialState = require('./initial-data.js');
const collections = ['groups', 'students', 'attendance', 'grades', 'homework', 'payments'];
const demoUsers = [
  ['admin','admin','Aziza Karimova'], ['ustoz','teacher','Sardor Qodirov'],
  ['oquvchi','student','Malika Karimova'], ['otaona','parent','Dilnoza Karimova']
];

// schema: optional separate Postgres schema (used by tests to stay isolated from real data).
// POSTGRES_URL is the name the Vercel ↔ Neon integration may use.
function openDatabase({ connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL, schema } = {}) {
  if (!connectionString) throw new Error('DATABASE_URL o‘rnatilmagan: .env fayliga (Vercel’da Settings → Environment Variables) Postgres ulanish manzilini yozing.');
  if (schema !== undefined && !/^[a-z_][a-z0-9_]*$/.test(schema)) throw new Error('Schema nomi noto‘g‘ri.');
  const pool = new Pool({ connectionString, max: Number(process.env.PG_POOL_MAX) || 5 });
  pool.on('error', error => console.error('Postgres:', error.message));
  const table = name => (schema ? `"${schema}".` : '') + `"${name}"`;

  async function transaction(fn, begin = 'BEGIN') {
    const client = await pool.connect();
    let broken;
    try {
      await client.query(begin);
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(rollbackError => { broken = rollbackError; });
      throw error;
    } finally { client.release(broken); }
  }
  // All collections are written in one statement (one round trip to the database):
  // rows are upserted by position and rows past the new length are deleted.
  async function write(client, state, bumpRevision) {
    const params = [], parts = [];
    collections.forEach((name, i) => {
      const positions = `$${2*i+1}::integer[]`, rows = `$${2*i+2}::json[]`;
      params.push(state[name].map((_, j) => j), state[name].map(row => JSON.stringify(row)));
      parts.push(`"delete_${name}" AS (DELETE FROM ${table(name)} WHERE position >= cardinality(${rows}))`,
        `"upsert_${name}" AS (INSERT INTO ${table(name)} (position,data) SELECT * FROM unnest(${positions}, ${rows}) ON CONFLICT (position) DO UPDATE SET data=EXCLUDED.data)`);
    });
    await client.query(`WITH ${parts.join(',')} ${bumpRevision ? `UPDATE ${table('metadata')} SET revision=revision+1 WHERE id=1` : 'SELECT 1'}`, params);
  }
  // A single statement sees one consistent snapshot of every table.
  async function read(client) {
    const columns = collections.map(name => `(SELECT coalesce(json_agg(data ORDER BY position),'[]') FROM ${table(name)}) AS "${name}"`);
    const { rows: [row] } = await client.query(`SELECT (SELECT revision FROM ${table('metadata')} WHERE id=1) AS revision, ${columns.join(',')}`);
    return { revision: row.revision, state: Object.fromEntries(collections.map(name => [name, row[name]])) };
  }
  async function init() {
    await transaction(async client => {
      // Serialize first start-up of several server instances.
      await client.query('SELECT pg_advisory_xact_lock(724113)');
      // Each entity is a separate row. JSON preserves legacy optional fields.
      await client.query([
        schema && `CREATE SCHEMA IF NOT EXISTS "${schema}"`,
        `CREATE TABLE IF NOT EXISTS ${table('metadata')} (id integer PRIMARY KEY CHECK (id=1), revision integer NOT NULL)`,
        `CREATE TABLE IF NOT EXISTS ${table('users')} (username text PRIMARY KEY, password_hash text NOT NULL, salt text NOT NULL, role text NOT NULL, name text NOT NULL)`,
        `CREATE TABLE IF NOT EXISTS ${table('sessions')} (token text PRIMARY KEY, username text NOT NULL, expires bigint NOT NULL)`,
        // Google sign-in: a user may have one linked e-mail address (compared case-insensitively).
        `ALTER TABLE ${table('users')} ADD COLUMN IF NOT EXISTS email text`,
        `CREATE UNIQUE INDEX IF NOT EXISTS users_email_idx ON ${table('users')} (lower(email))`,
        // Self-registration: new accounts wait as 'pending' until an administrator activates them.
        // Accounts created through Google have no password.
        `ALTER TABLE ${table('users')} ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active'`,
        `ALTER TABLE ${table('users')} ADD COLUMN IF NOT EXISTS created bigint`,
        `ALTER TABLE ${table('users')} ALTER COLUMN password_hash DROP NOT NULL`,
        `ALTER TABLE ${table('users')} ALTER COLUMN salt DROP NOT NULL`,
        ...collections.map(name => `CREATE TABLE IF NOT EXISTS ${table(name)} (position integer PRIMARY KEY, data json NOT NULL)`)
      ].filter(Boolean).join(';\n'));
      const created = await client.query(`INSERT INTO ${table('metadata')} VALUES (1,0) ON CONFLICT DO NOTHING RETURNING id`);
      if (created.rowCount) await write(client, initialState());
      const { rows } = await client.query(`SELECT username FROM ${table('users')}`);
      const existing = new Set(rows.map(row => row.username));
      for (const [username, role, name] of demoUsers) {
        if (existing.has(username)) continue;
        const salt = randomBytes(16).toString('hex');
        await client.query(`INSERT INTO ${table('users')} VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
          [username, scryptSync(username+'123', salt, 64).toString('hex'), salt, role, name]);
      }
    });
  }
  // Initialise lazily; a failed start (e.g. network) is retried on the next request.
  let ready;
  const ensure = () => (ready ??= init().catch(error => { ready = undefined; throw error; }));
  const run = async (fn, begin) => { await ensure(); return transaction(fn, begin); };
  const one = async (text, params) => { await ensure(); return (await pool.query(text, params)).rows[0]; };

  return {
    ready: ensure, table, pool,
    query: async (text, params) => { await ensure(); return pool.query(text, params); },
    findUser: username => one(`SELECT * FROM ${table('users')} WHERE username=$1`, [username]),
    findUserByEmail: email => one(`SELECT username,role,name,status FROM ${table('users')} WHERE lower(email)=lower($1)`, [email]),
    // email null unlinks Google sign-in. Returns false when the user does not exist.
    setEmail: async (username, email) => (await run(client => client.query(`UPDATE ${table('users')} SET email=$2 WHERE username=$1`, [username, email]))).rowCount === 1,
    // Returns false when the username or e-mail is already taken.
    createUser: async ({ username, name, role, status, email = null, password }) => {
      const salt = password ? randomBytes(16).toString('hex') : null;
      const row = await one(`INSERT INTO ${table('users')} (username,password_hash,salt,role,name,email,status,created) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING username`,
        [username, password ? scryptSync(password, salt, 64).toString('hex') : null, salt, role, name, email, status, Date.now()]);
      return !!row;
    },
    countPending: async () => (await one(`SELECT count(*)::integer AS n FROM ${table('users')} WHERE status='pending'`)).n,
    listUsers: async () => { await ensure(); return (await pool.query(`SELECT username,name,role,status,email,created FROM ${table('users')} ORDER BY status='pending' DESC, created DESC NULLS LAST, username`)).rows; },
    // Returns 'ok', 'missing' or 'email_taken'. Users who are no longer active are signed out.
    updateUser: (username, { name, role, status, email }) => run(async client => {
      try {
        const { rowCount } = await client.query(`UPDATE ${table('users')} SET name=$2, role=$3, status=$4, email=$5 WHERE username=$1`, [username, name, role, status, email]);
        if (!rowCount) return 'missing';
      } catch (error) { if (error.code === '23505') return 'email_taken'; throw error; }
      if (status !== 'active') await client.query(`DELETE FROM ${table('sessions')} WHERE username=$1`, [username]);
      return 'ok';
    }),
    deleteUser: username => run(async client => {
      await client.query(`DELETE FROM ${table('sessions')} WHERE username=$1`, [username]);
      return (await client.query(`DELETE FROM ${table('users')} WHERE username=$1`, [username])).rowCount === 1;
    }),
    sessionUser: token => one(`SELECT u.username,u.role,u.name FROM ${table('sessions')} s JOIN ${table('users')} u ON u.username=s.username WHERE s.token=$1 AND s.expires>$2 AND u.status='active'`, [token, Date.now()]),
    createSession: (token, username, expires, previous) => one(`WITH expired AS (DELETE FROM ${table('sessions')} WHERE expires<=$1 OR token=$2) INSERT INTO ${table('sessions')} VALUES ($3,$4,$5)`,
      [Date.now(), previous, token, username, expires]),
    // Returns false when the user does not exist. Signs the user out everywhere.
    setPassword: (username, password) => run(async client => {
      const salt = randomBytes(16).toString('hex');
      const { rowCount } = await client.query(`UPDATE ${table('users')} SET password_hash=$2, salt=$3 WHERE username=$1`,
        [username, scryptSync(password, salt, 64).toString('hex'), salt]);
      await client.query(`DELETE FROM ${table('sessions')} WHERE username=$1`, [username]);
      return rowCount === 1;
    }),
    deleteSession: token => one(`DELETE FROM ${table('sessions')} WHERE token=$1`, [token]),
    snapshot: async () => { await ensure(); return read(pool); },
    read: async () => { await ensure(); return (await read(pool)).state; },
    // Replace all records without changing the revision (used by tests and maintenance).
    write: state => run(client => write(client, state)),
    // fn(current, revision) returns the next state or throws; the revision row lock makes saves sequential.
    update: fn => run(async client => {
      await client.query(`SELECT revision FROM ${table('metadata')} WHERE id=1 FOR UPDATE`);
      const { state: current, revision } = await read(client);
      const next = await fn(current, revision);
      await write(client, next, true);
      return { state: next, revision: revision + 1 };
    }),
    close: () => pool.end()
  };
}
module.exports = { openDatabase, collections };
