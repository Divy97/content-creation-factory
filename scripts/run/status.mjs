#!/usr/bin/env node
// One line per stage: `node scripts/run/status.mjs <run> [--json]`. Read only, so it takes no lock.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { report } from './runner.mjs';

export function statusText(rows) {
  const width = Math.max(...rows.map((r) => r.id.length));
  return rows.map((r) => `${r.state.padEnd(8)} ${r.id.padEnd(width)}  ${r.note}`.trimEnd()).join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dir, flag] = process.argv.slice(2);
  if (!dir) { console.error('usage: status.mjs <run> [--json]'); process.exit(1); }
  const rows = await report(resolve(dir));
  console.log(flag === '--json' ? JSON.stringify({ stages: rows }) : statusText(rows));
}
