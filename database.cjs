const { DatabaseSync } = require('node:sqlite');
const { mkdirSync } = require('node:fs');
const { dirname } = require('node:path');
const { randomBytes, scryptSync } = require('node:crypto');
const initialState = require('./initial-data.js');
const collections = ['groups', 'students', 'attendance', 'grades', 'homework', 'payments'];

function openDatabase(filename) {
  mkdirSync(dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS metadata (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS users (username TEXT PRIMARY KEY, password_hash TEXT NOT NULL, salt TEXT NOT NULL, role TEXT NOT NULL, name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, username TEXT NOT NULL, expires INTEGER NOT NULL);`);
  // Each entity is a separate SQLite row. JSON preserves legacy optional fields.
  for (const table of collections) db.exec(`CREATE TABLE IF NOT EXISTS ${table} (position INTEGER PRIMARY KEY, data TEXT NOT NULL CHECK(json_valid(data)))`);
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  function write(state) {
    for (const table of collections) {
      db.exec(`DELETE FROM ${table}`);
      const insert = db.prepare(`INSERT INTO ${table} (position,data) VALUES (?,?)`);
      state[table].forEach((row, i) => insert.run(i, JSON.stringify(row)));
    }
  }
  transaction(() => {
    if (!db.prepare('SELECT id FROM metadata WHERE id=1').get()) {
      write(initialState());
      db.prepare('INSERT INTO metadata VALUES (1,0)').run();
    }
    const insert = db.prepare('INSERT OR IGNORE INTO users VALUES (?,?,?,?,?)');
    for (const [username, role, name] of [
      ['admin','admin','Aziza Karimova'], ['ustoz','teacher','Sardor Qodirov'],
      ['oquvchi','student','Malika Karimova'], ['otaona','parent','Dilnoza Karimova']
    ]) {
      if (db.prepare('SELECT username FROM users WHERE username=?').get(username)) continue;
      const salt = randomBytes(16).toString('hex');
      insert.run(username, scryptSync(username+'123', salt, 64).toString('hex'), salt, role, name);
    }
  });
  return { db, transaction, write,
    revision: () => db.prepare('SELECT revision FROM metadata WHERE id=1').get().revision,
    read: () => Object.fromEntries(collections.map(table => [table, db.prepare(`SELECT data FROM ${table} ORDER BY position`).all().map(row => JSON.parse(row.data))]))
  };
}
module.exports = { openDatabase, collections };
