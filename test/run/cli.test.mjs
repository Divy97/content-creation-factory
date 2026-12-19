import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../../scripts/factory.mjs', import.meta.url));
const cli = (...args) => {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, FACTORY_FAKE: '1' } });
  return { code: r.status, out: r.stdout.trim(), err: r.stderr };
};

test('new makes a dated, slugged run folder, and a second call with the same topic gets its own', () => {
  const runs = mkdtempSync(join(tmpdir(), 'factory-cli-'));
  const a = JSON.parse(cli('new', 'Delimitation bill 2026, India', '--runs', runs).out).run;
  const b = JSON.parse(cli('new', 'Delimitation bill 2026, India', '--runs', runs).out).run;
  assert.match(basename(a), /^\d{4}-\d{2}-\d{2}-delimitation-bill-2026-india$/);
  assert.equal(basename(b), `${basename(a)}-2`);
});

test('next prints one JSON object with the brief task, and status prints one line per stage', () => {
  const runs = mkdtempSync(join(tmpdir(), 'factory-cli-'));
  const dir = JSON.parse(cli('new', 'Christmas', '--runs', runs, '--lang', 'en').out).run;
  const r = cli('next', dir);
  const res = JSON.parse(r.out);
  assert.equal(res.status, 'tasks');
  assert.equal(res.stage, 'brief');
  assert.equal(res.tasks[0].out[0], join(dir, 'brief.json'));
  const status = cli('status', dir).out.split('\n');
  assert.match(status[0], /^pending\s+brief/);
  assert.match(status[1], /^pending\s+research/);
  assert.equal(JSON.parse(cli('status', dir, '--json').out).stages[0].id, 'brief');
});

test('bad usage prints an error object and exits 1', () => {
  const r = cli('nonsense');
  assert.equal(r.code, 1);
  assert.match(JSON.parse(r.out).error, /usage/);
});
