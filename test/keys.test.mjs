import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { inspect } from 'node:util';
import { loadKeys, saveKey } from '../scripts/keys.mjs';
import { withCleanEnv } from './helpers.mjs';

const writeKeys = (dir, text, mode = 0o600) => {
  const file = join(dir, 'keys.env');
  writeFileSync(file, text, { mode });
  chmodSync(file, mode);
};

test('env only', () => withCleanEnv({ GEMINI_API_KEY: 'env-gem' }, () => {
  const k = loadKeys();
  assert.equal(k.GEMINI_API_KEY.value, 'env-gem');
  assert.equal(k.GEMINI_API_KEY.source, 'env');
  assert.equal(k.SARVAM_API_KEY, null);
}));

test('file only', () => withCleanEnv({}, (dir) => {
  writeKeys(dir, '# comment\nGEMINI_API_KEY=file-gem\nexport SARVAM_API_KEY="file-sar"\n');
  const k = loadKeys();
  assert.equal(k.GEMINI_API_KEY.value, 'file-gem');
  assert.equal(k.GEMINI_API_KEY.source, 'file');
  assert.equal(k.SARVAM_API_KEY.value, 'file-sar');
}));

test('env wins over plugin config, which wins over the file', () => withCleanEnv({
  GEMINI_API_KEY: 'env-gem',
  CLAUDE_PLUGIN_OPTION_GEMINI_API_KEY: 'plugin-gem',
  CLAUDE_PLUGIN_OPTION_SARVAM_API_KEY: 'plugin-sar',
}, (dir) => {
  writeKeys(dir, 'GEMINI_API_KEY=file-gem\nSARVAM_API_KEY=file-sar\n');
  const k = loadKeys();
  assert.deepEqual([k.GEMINI_API_KEY.value, k.GEMINI_API_KEY.source], ['env-gem', 'env']);
  assert.deepEqual([k.SARVAM_API_KEY.value, k.SARVAM_API_KEY.source], ['plugin-sar', 'plugin-config']);
}));

test('neither gives null for every key', () => withCleanEnv({}, () => {
  assert.deepEqual(loadKeys(), { GEMINI_API_KEY: null, SARVAM_API_KEY: null });
}));

test('empty and blank values count as absent', () => withCleanEnv({ GEMINI_API_KEY: '  ' }, (dir) => {
  writeKeys(dir, 'GEMINI_API_KEY=\n');
  assert.equal(loadKeys().GEMINI_API_KEY, null);
}));

test('a key file readable by group or others is refused with the fix', { skip: process.platform === 'win32' }, () => withCleanEnv({}, (dir) => {
  for (const mode of [0o644, 0o640, 0o604]) {
    writeKeys(dir, 'GEMINI_API_KEY=file-gem-SECRET\n', mode);
    assert.throws(() => loadKeys(), (e) => {
      assert.match(e.message, /chmod 600/);
      assert.ok(!e.message.includes('SECRET'));
      return true;
    });
  }
  assert.equal(loadKeys({ useFile: false }).GEMINI_API_KEY, null);
}));

test('saveKey creates a mode 600 file and loadKeys reads it back', () => withCleanEnv({}, (dir) => {
  saveKey('GEMINI_API_KEY', ' abc123 ');
  if (process.platform !== 'win32') assert.equal(statSync(join(dir, 'keys.env')).mode & 0o777, 0o600);
  assert.equal(loadKeys().GEMINI_API_KEY.value, 'abc123');
}));

test('saving twice keeps one line and the second value', () => withCleanEnv({}, (dir) => {
  saveKey('GEMINI_API_KEY', 'first');
  saveKey('SARVAM_API_KEY', 'sarvam');
  saveKey('GEMINI_API_KEY', 'second');
  const lines = readFileSync(join(dir, 'keys.env'), 'utf8').trim().split('\n');
  assert.equal(lines.filter((l) => l.startsWith('GEMINI_API_KEY=')).length, 1);
  assert.equal(lines.length, 2);
  const k = loadKeys();
  assert.equal(k.GEMINI_API_KEY.value, 'second');
  assert.equal(k.SARVAM_API_KEY.value, 'sarvam');
}));

test('saveKey replaces an export line, fixes a loose mode, and leaves no temp file', { skip: process.platform === 'win32' }, () => withCleanEnv({}, (dir) => {
  writeKeys(dir, 'export GEMINI_API_KEY=old\n', 0o644);
  saveKey('GEMINI_API_KEY', 'new');
  assert.equal(statSync(join(dir, 'keys.env')).mode & 0o777, 0o600);
  assert.equal(readFileSync(join(dir, 'keys.env'), 'utf8'), 'GEMINI_API_KEY=new\n');
  assert.deepEqual(readdirSync(dir), ['keys.env']);
}));

test('saveKey rejects unknown names and multi-line values without echoing them', () => withCleanEnv({}, (dir) => {
  assert.throws(() => saveKey('NOPE', 'x'), /unknown key name/);
  assert.throws(() => saveKey('GEMINI_API_KEY', ''), /one non-empty line/);
  assert.throws(() => saveKey('GEMINI_API_KEY', 'line1\nSARVAM_API_KEY=injected'), (e) => !/line1|injected/.test(e.message));
  assert.throws(() => saveKey('SECRET-LOOKING-NAME-abc', 'v'), (e) => !e.message.includes('SECRET-LOOKING-NAME-abc'));
  assert.ok(!existsSync(join(dir, 'keys.env')));
}));

test('key values never show in JSON.stringify, util.inspect, spread, or String()', () => withCleanEnv({ GEMINI_API_KEY: 'ENVSECRET' }, (dir) => {
  saveKey('SARVAM_API_KEY', 'FILESECRET');
  const k = loadKeys();
  const views = [
    JSON.stringify(k),
    inspect(k),
    inspect(k, { depth: 5, showHidden: false }),
    JSON.stringify({ ...k.GEMINI_API_KEY }),
    String(k.GEMINI_API_KEY),
    `${k.SARVAM_API_KEY}`,
    JSON.stringify(Object.entries(k)),
  ];
  for (const v of views) assert.ok(!/ENVSECRET|FILESECRET/.test(v), v);
  assert.equal(k.GEMINI_API_KEY.value, 'ENVSECRET');
  assert.equal(k.SARVAM_API_KEY.value, 'FILESECRET');
}));

test('setup-key reads the value from stdin, saves it, and prints no value', () => withCleanEnv({}, (dir) => {
  const script = new URL('../scripts/setup-key.mjs', import.meta.url).pathname;
  const r = spawnSync(process.execPath, [script, 'GEMINI_API_KEY'], { input: 'STDINSECRET\n', encoding: 'utf8', env: process.env });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!(r.stdout + r.stderr).includes('STDINSECRET'));
  assert.equal(loadKeys().GEMINI_API_KEY.value, 'STDINSECRET');
  assert.equal(spawnSync(process.execPath, [script, 'WRONG'], { input: 'x', encoding: 'utf8', env: process.env }).status, 2);
}));
