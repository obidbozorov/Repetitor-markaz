// Vercel build: copy only the browser files to public/, so server code and config are never served.
const fs = require('node:fs');
const path = require('node:path');
const { assets, versionedHtml } = require('./server.cjs');

const output = path.join(__dirname, 'public');
fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output);
for (const file of assets) {
  const source = path.join(__dirname, file), target = path.join(output, file);
  if (file.endsWith('.html')) fs.writeFileSync(target, versionedHtml(fs.readFileSync(source, 'utf8')));
  else fs.copyFileSync(source, target);
}
console.log(`public/: ${assets.join(', ')}`);
