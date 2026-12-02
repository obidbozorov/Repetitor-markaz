// Vercel function: every /api/* request is rewritten here (see vercel.json).
// The store is created once per instance and reused between requests.
const { attachDatabasePool } = require('@vercel/functions');
const { openDatabase } = require('../database.cjs');
const { createHandler } = require('../server.cjs');

const store = openDatabase();
// Lets Vercel close idle Postgres connections before the instance is suspended.
attachDatabasePool(store.pool);

module.exports = createHandler(store);
