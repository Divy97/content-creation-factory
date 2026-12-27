import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { test } from 'node:test';
import { cleanLook, loadLook, saveLook } from '../scripts/house.mjs';
import { loadAccount, saveAccount } from '../scripts/account.mjs';
import { tmp, withCleanEnv } from './helpers.mjs';

const script = (name) => fileURLToPath(new URL(`../scripts/${name}.mjs`, import.meta.url));
const node = (name, args, config) => spawnSync(process.execPath, [script(name), ...args], { encoding: 'utf8', env: { ...process.env, FACTORY_FAKE: '1', FACTORY_CONFIG_DIR: config } });

test('a house look is one tidy line, and an empty or huge one is refused', () => {
  assert.equal(cleanLook('  small figurines\n in dioramas '), 'small figurines in dioramas');
  for (const bad of ['', '   ', 'x'.repeat(301)]) assert.throws(() => cleanLook(bad), /house look is one line/);
});

test('the house look is saved and cleared next to the account name, and neither touches the other', () => withCleanEnv({}, (dir) => {
  assert.equal(loadLook(), null);
  writeFileSync(join(dir, 'settings.json'), '{"other":1}');
  saveAccount('me');
  saveLook('hand-painted figurines');
  assert.equal(loadLook(), 'hand-painted figurines');
  assert.equal(loadAccount(), 'me');
  saveLook(null);
  assert.equal(loadLook(), null);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8')), { other: 1, account: 'me' });
}));

test('a new run keeps its own copy of the house look, and without one there is no file', () => {
  const config = tmp();
  const start = () => JSON.parse(node('factory', ['new', 'Christmas', '--runs', tmp()], config).stdout).run;
  assert.equal(existsSync(join(start(), 'house.json')), false);
  assert.match(node('house', ['small', 'figurines'], config).stdout, /house look: small figurines/);
  const run = start();
  node('house', ['--clear'], config);
  assert.deepEqual(JSON.parse(readFileSync(join(run, 'house.json'), 'utf8')), { look: 'small figurines' });
  assert.match(node('house', [], config).stdout, /no house look set/);
});
