import assert from 'node:assert/strict';
import { chmodSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { HYPERFRAMES_VERSION } from '../scripts/versions.mjs';
import { fakeBin, tmp } from './helpers.mjs';

const doctor = new URL('../scripts/doctor.mjs', import.meta.url).pathname;
const FEATURES = 'image_generation                        stable             true';

/** Builds a PATH holding only fake tools. `skip` leaves tools out. */
function setup({ skip = [], hyperframes = HYPERFRAMES_VERSION } = {}) {
  const bin = tmp('factory-bin-');
  const tools = {
    ffmpeg: 'echo "ffmpeg version 7.1 Copyright"',
    ffprobe: 'echo "ffprobe version 7.1 Copyright"',
    claude: 'echo "2.1.0 (Claude Code)"',
    npx: `echo ${hyperframes}`,
    codex: `case "$1" in
  --version) echo "codex-cli 0.9.9" ;;
  login) [ "$FAKE_CODEX_LOGIN" = out ] && exit 1; echo "Logged in" ;;
  features) echo "$FAKE_CODEX_FEATURES" ;;
esac`,
  };
  for (const [name, body] of Object.entries(tools)) if (!skip.includes(name)) fakeBin(bin, name, body);
  return { bin, config: tmp('factory-cfg-') };
}

function run({ bin, config }, env = {}, args = []) {
  const r = spawnSync(process.execPath, [doctor, ...args], {
    encoding: 'utf8',
    env: { PATH: bin, HOME: config, FACTORY_CONFIG_DIR: config, FAKE_CODEX_FEATURES: FEATURES, ...env },
  });
  return { code: r.status, out: r.stdout, err: r.stderr, lines: r.stdout.trim().split('\n') };
}

const line = (r, re) => r.lines.find((l) => re.test(l));

test('everything present ends in doctor ok with exit 0 and sources, not values', () => {
  const r = run(setup(), { GEMINI_API_KEY: 'GEMSECRET', SARVAM_API_KEY: 'SARSECRET' });
  assert.equal(r.code, 0, r.out);
  assert.equal(r.lines.at(-1), 'doctor ok');
  assert.match(line(r, /codex image_generation/), /^ok\s+codex image_generation ok$/);
  assert.match(line(r, /^ok\s+GEMINI_API_KEY/), /GEMINI_API_KEY set \(from env\)/);
  assert.ok(!/GEMSECRET|SARSECRET/.test(r.out + r.err));
});

test('no keys fails, names each key and the command that sets it, and SARVAM only warns', () => {
  const r = run(setup());
  assert.equal(r.code, 1);
  assert.equal(r.lines.at(-1), 'doctor failed');
  assert.match(line(r, /^fail\s+GEMINI_API_KEY/), /setup-key\.mjs" GEMINI_API_KEY$/);
  assert.match(line(r, /^warn\s+SARVAM_API_KEY/), /setup-key\.mjs" SARVAM_API_KEY$/);
});

test('only a Sarvam key missing still passes', () => {
  const r = run(setup(), { GEMINI_API_KEY: 'g' });
  assert.equal(r.code, 0, r.out);
  assert.match(line(r, /SARVAM_API_KEY/), /^warn/);
});

test('ffmpeg missing fails with the install command', () => {
  const r = run(setup({ skip: ['ffmpeg'] }), { GEMINI_API_KEY: 'g' });
  assert.equal(r.code, 1);
  assert.match(line(r, /^fail\s+ffmpeg/), /not found\. Fix: (brew install ffmpeg|sudo apt install ffmpeg|winget install ffmpeg)/);
  assert.equal(r.lines.at(-1), 'doctor failed');
});

test('ffprobe missing fails on its own line', () => {
  const r = run(setup({ skip: ['ffprobe'] }), { GEMINI_API_KEY: 'g' });
  assert.match(line(r, /^fail\s+ffprobe/), /Fix:/);
});

test('hyperframes at the wrong version fails with the pinned install command', () => {
  const r = run(setup({ hyperframes: '0.0.1' }), { GEMINI_API_KEY: 'g' });
  assert.equal(r.code, 1);
  assert.match(line(r, /^fail\s+hyperframes/), new RegExp(`Fix: npx --yes hyperframes@${HYPERFRAMES_VERSION}`));
});

test('codex missing with a Gemini key warns that images fall back to Gemini', () => {
  const r = run(setup({ skip: ['codex'] }), { GEMINI_API_KEY: 'g' });
  assert.equal(r.code, 0, r.out);
  assert.match(line(r, /codex/), /^warn\s+codex not installed, image generation falls back to Gemini/);
});

test('codex missing without a Gemini key fails', () => {
  const r = run(setup({ skip: ['codex'] }));
  assert.match(line(r, /codex/), /^fail\s+codex not installed and no GEMINI_API_KEY/);
});

test('codex logged out with a Gemini key falls back and still passes', () => {
  const r = run(setup(), { GEMINI_API_KEY: 'g', FAKE_CODEX_LOGIN: 'out' });
  assert.equal(r.code, 0, r.out);
  assert.match(line(r, /^warn\s+codex not logged in/), /^warn\s+codex not logged in, image generation falls back to Gemini\. Fix: codex login$/);
  assert.ok(!line(r, /image_generation/));
});

test('image_generation off or renamed is reported apart from login', () => {
  const off = run(setup(), { GEMINI_API_KEY: 'g', FAKE_CODEX_FEATURES: 'image_generation   stable   false' });
  assert.match(line(off, /image_generation/), /^warn\s+codex image_generation is off/);
  const renamed = run(setup(), { GEMINI_API_KEY: 'g', FAKE_CODEX_FEATURES: 'image_gen   stable   true' });
  assert.match(line(renamed, /image_generation/), /^warn\s+codex has no image_generation feature \(renamed\?\)/);
});

test('one judge CLI missing only warns', () => {
  const r = run(setup({ skip: ['claude'] }), { GEMINI_API_KEY: 'g' });
  assert.equal(r.code, 0, r.out);
  assert.match(line(r, /judge/), /^warn\s+judge: claude not found/);
});

test('a key file readable by others fails with chmod, and env keys still count', { skip: process.platform === 'win32' }, () => {
  const s = setup();
  const file = join(s.config, 'keys.env');
  writeFileSync(file, 'SARVAM_API_KEY=FILESECRET\n');
  chmodSync(file, 0o644);
  const r = run(s, { GEMINI_API_KEY: 'g' });
  assert.equal(r.code, 1);
  assert.match(line(r, /^fail\s+.*readable by other users/), /Fix: chmod 600/);
  assert.match(line(r, /GEMINI_API_KEY/), /^ok/);
  assert.ok(!r.out.includes('FILESECRET'));
});

test('environment beats the key file and doctor says so', () => {
  const s = setup();
  const file = join(s.config, 'keys.env');
  writeFileSync(file, 'GEMINI_API_KEY=FILESECRET\n', { mode: 0o600 });
  const r = run(s, { GEMINI_API_KEY: 'ENVSECRET' });
  assert.match(line(r, /^ok\s+GEMINI_API_KEY/), /from env/);
  const fileOnly = run(s);
  assert.match(line(fileOnly, /^ok\s+GEMINI_API_KEY/), /from file/);
  assert.ok(!/ENVSECRET|FILESECRET/.test(r.out + fileOnly.out));
});

test('--json prints one object and never a key value', () => {
  const r = run(setup(), { GEMINI_API_KEY: 'JSONSECRET' }, ['--json']);
  const j = JSON.parse(r.out);
  assert.equal(j.ok, true);
  assert.ok(j.checks.every((c) => c.id && c.status && c.message));
  assert.deepEqual(j.checks.find((c) => c.id === 'GEMINI_API_KEY').status, 'ok');
  assert.ok(!r.out.includes('JSONSECRET'));
});

test('runs in under 3 seconds', () => {
  const t = Date.now();
  run(setup(), { GEMINI_API_KEY: 'g' });
  assert.ok(Date.now() - t < 3000);
});

test('a missing account name is not a warning, and a saved one is shown', () => {
  const s = setup();
  assert.match(line(run(s, { GEMINI_API_KEY: 'g' }), /account name/), /^ok\s+account name not set \(optional\)/);
  writeFileSync(join(s.config, 'settings.json'), '{"account":"mychannel"}');
  assert.match(line(run(s, { GEMINI_API_KEY: 'g' }), /account name/), /^ok\s+account name @mychannel/);
});
