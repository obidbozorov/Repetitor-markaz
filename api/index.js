// Vercel function: every /api/* request is rewritten here (see vercel.json).
// The store is created once per instance and reused between requests.
const { attachDatabasePool } = require('@vercel/functions');
const { openDatabase } = require('../database.cjs');
const { createHandler } = require('../server.cjs');

let handler;
module.exports = async (req, res) => {
  try {
    if (!handler) {
      const store = openDatabase();
      // Lets Vercel close idle Postgres connections before the instance is suspended.
      attachDatabasePool(store.pool);
      handler = createHandler(store);
    }
  } catch (error) {
    // Configuration problem (e.g. missing DATABASE_URL): answer with JSON instead of crashing the function.
    console.error(error);
    res.writeHead(500, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' });
    return res.end(JSON.stringify({ error: 'Server sozlanmagan: ' + error.message }));
  }
  return handler(req, res);
};
