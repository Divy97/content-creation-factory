import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { cleanAccount, loadAccount, saveAccount, withAccount } from '../scripts/account.mjs';
import { tmp, withCleanEnv } from './helpers.mjs';

const script = (name) => fileURLToPath(new URL(`../scripts/${name}.mjs`, import.meta.url));
const node = (name, args, config) => spawnSync(process.execPath, [script(name), ...args], { encoding: 'utf8', env: { ...process.env, FACTORY_FAKE: '1', FACTORY_CONFIG_DIR: config } });

test('a name, an @name and a profile link all become the bare name', () => {
  for (const given of ['my.channel', '@my.channel', ' @my.channel ', 'https://www.instagram.com/my.channel/?hl=en', 'youtube.com/@my.channel']) {
    assert.equal(cleanAccount(given), 'my.channel', given);
  }
  for (const bad of ['', '@', 'two words', '<b>x</b>', 'a'.repeat(31), 'https://example.com/me']) assert.throws(() => cleanAccount(bad), /account name has/, bad);
});

test('the name is optional, saved, changed and cleared, and other settings stay', () => withCleanEnv({}, (dir) => {
  assert.equal(loadAccount(), null);
  writeFileSync(join(dir, 'settings.json'), '{"other":1}');
  saveAccount('@one');
  saveAccount('two');
  assert.equal(loadAccount(), 'two');
  assert.throws(() => saveAccount('not valid'));
  assert.equal(loadAccount(), 'two');
  saveAccount(null);
  assert.equal(loadAccount(), null);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8')), { other: 1 });
}));

const shot = (id, ...labels) => ({ id, labels });
const follow = { id: 'f', style: 'title', text: 'Follow for more' };
const share = { id: 's', style: 'tag', text: 'Send to a friend' };

test('the name goes under the follow label of the last shot only, and the input is not changed', () => {
  const shots = [shot('s01', follow), shot('s02', share, follow)];
  const out = withAccount(shots, 'me');
  assert.deepEqual(out[0], shots[0]);
  assert.deepEqual(out[1].labels, [share, { ...follow, sub: '@me' }]);
  assert.equal(follow.sub, undefined);
});

test('an ending in another language uses its title, and no name or no label changes nothing', () => {
  const hindi = { ...follow, text: 'फॉलो करें' };
  assert.equal(withAccount([shot('s01', share, hindi)], 'me')[0].labels[1].sub, '@me');
  const shots = [shot('s01', follow)];
  assert.equal(withAccount(shots, null), shots);
  const bare = [{ id: 's01' }];
  assert.equal(withAccount(bare, 'me'), bare);
});

test('a new run keeps its own copy of the name, and without one there is no file', () => {
  const config = tmp();
  const start = () => JSON.parse(node('factory', ['new', 'Christmas', '--runs', tmp()], config).stdout).run;
  assert.equal(existsSync(join(start(), 'account.json')), false);
  assert.match(node('account', ['@mychannel'], config).stdout, /account @mychannel/);
  const run = start();
  node('account', ['--clear'], config);
  assert.deepEqual(JSON.parse(readFileSync(join(run, 'account.json'), 'utf8')), { account: 'mychannel' });
  assert.match(node('account', [], config).stdout, /no account name set/);
  assert.equal(node('account', ['no good'], config).status, 1);
});
