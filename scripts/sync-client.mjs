// Copies the pure engine modules (lib/*.js, single source of truth, covered
// by npm test) into public/lib/ so the browser UI imports the exact same
// code the tests verify. Run after any lib change: node scripts/sync-client.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dest = path.join(root, 'public', 'lib');
fs.mkdirSync(dest, { recursive: true });
for (const f of ['perps.js', 'prediction.js', 'backtest.js']) {
  fs.copyFileSync(path.join(root, 'lib', f), path.join(dest, f));
  console.log(`synced lib/${f} -> public/lib/${f}`);
}
