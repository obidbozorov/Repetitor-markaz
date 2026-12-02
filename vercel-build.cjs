// Vercel build: copy only the browser files to public/, so server code and config are never served.
const fs = require('node:fs');
const path = require('node:path');
const { assets } = require('./server.cjs');

const output = path.join(__dirname, 'public');
fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output);
for (const file of assets) fs.copyFileSync(path.join(__dirname, file), path.join(output, file));
console.log(`public/: ${assets.join(', ')}`);
