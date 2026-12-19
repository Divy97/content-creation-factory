// A finished English run becomes a Hindi and a Gujarati video through the real runner and the real `lang` command.
// Pictures come from the fake image provider, the voice for the translations from the Sarvam stand-in, and the
// translation task is done by the test, as a host agent would.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { generate } from '../../scripts/images/fake.mjs';
import { next } from '../../scripts/run/runner.mjs';
import { createRun } from '../../scripts/run/store.mjs';
import { stagesFor } from '../../scripts/run/stages.mjs';
import { probe } from '../../scripts/scene/media.mjs';
import { hyperframesReady } from '../scene/helpers.mjs';
import { calls, installFakeSarvam, wordsOf } from './fake-sarvam.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const read = (p) => JSON.parse(readFileSync(here(p), 'utf8'));
const FACTORY = here('../../scripts/factory.mjs');
const PRELOAD = here('./fake-sarvam.mjs');

let ready = false;
before(async () => { ready = await hyperframesReady(); });

const only = (ids) => (run) => stagesFor(run).filter((s) => ids.includes(s.id));
const withEnv = async (env, fn) => {
  const saved = { ...process.env };
  for (const [k, v] of Object.entries(env)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  try { return await fn(); } finally { for (const k of Object.keys(process.env)) delete process.env[k]; Object.assign(process.env, saved); }
};
const go = (dir, ids, logs = []) => next(dir, { log: (s) => logs.push(s), stagesFor: only(ids) });
const files = (dir) => readdirSync(dir).sort().map((f) => `${f}:${statSync(join(dir, f)).mtimeMs}`);
const lang = (dir, code) => JSON.parse(spawnSync(process.execPath, [FACTORY, 'lang', dir, code], { encoding: 'utf8' }).stdout);

test('a finished English run becomes out/final.hi.mp4 and out/final.gu.mp4 and reuses every picture', async (t) => {
  if (!ready) return t.skip('hyperframes is not available offline here');
  const dir = mkdtempSync(join(tmpdir(), 'factory-lang-e2e-'));
  createRun(dir, { lang: 'en' });
  mkdirSync(join(dir, 'frames'), { recursive: true });
  mkdirSync(join(dir, 'cuts/final'), { recursive: true });
  await generate({ prompt: 'TASK: peak\nSTYLE: cut paper', out: join(dir, 'frames/peak-C01.png') });
  copyFileSync(here('../fixtures/run/style.json'), join(dir, 'style.json'));
  copyFileSync(here('../fixtures/script/brief.json'), join(dir, 'brief.json'));
  copyFileSync(here('../fixtures/script/ledger.json'), join(dir, 'ledger.json'));
  copyFileSync(here('../fixtures/script/script.json'), join(dir, 'script.json'));
  copyFileSync(here('../fixtures/lang/shots.json'), join(dir, 'cuts/final/shots.json'));
  process.stderr.write(`# e2e run folder: ${dir}\n`);

  // 1. The English video, with the fake voice and the fake pictures.
  const english = await withEnv({ FACTORY_FAKE: '1' }, () => go(dir, ['voice', 'assets:final', 'build:final', 'render:final']));
  assert.equal(english.status, 'done', JSON.stringify(english));
  assert.ok(existsSync(join(dir, 'out/final.mp4')));
  const generated = readFileSync(join(dir, 'gen.jsonl'), 'utf8').trim().split('\n').length;
  assert.ok(generated > 5, `${generated} pictures made for the English video`);
  const assetFiles = files(join(dir, 'assets'));

  // 2. The command queues, and says so a second time without queueing again.
  assert.equal(lang(dir, 'hi').queued, true);
  assert.equal(lang(dir, 'hi').queued, false);
  assert.equal(lang(dir, 'gu').queued, true);
  assert.match(lang(dir, 'fr').error, /not a language this release can voice/);
  assert.match(lang(dir, 'en').error, /already in/);

  // 3. The translate tasks come out as briefs, and the test plays the agent.
  const ids = ['translate:hi', 'translate:gu', 'voice:hi', 'voice:gu', 'build:hi', 'render:hi', 'build:gu', 'render:gu'];
  let r = await go(dir, ids.slice(0, 2));
  const seen = [];
  while (r.status === 'tasks') {
    for (const task of r.tasks) {
      const brief = readFileSync(task.prompt, 'utf8');
      assert.ok(!brief.includes('{{'), 'every brief value is filled');
      seen.push(basename(task.out[0]) + brief.match(/Translate the script into (\w+)/)[1]);
      const code = task.out[0].includes('/cuts/hi/') ? 'hi' : 'gu';
      writeFileSync(task.out[0], JSON.stringify(read(`../fixtures/lang/${code}.script.json`)));
    }
    r = await go(dir, ids.slice(0, 2));
  }
  assert.equal(r.status, 'done', JSON.stringify(r));
  assert.deepEqual(seen, ['script.jsonHindi', 'script.jsonGujarati']);

  // 4. The voices come from the Sarvam stand-in. The stage runs it in a child process too.
  calls.tts.length = 0;
  const restore = installFakeSarvam();
  try {
    const words = JSON.stringify([...wordsOf(read('../fixtures/lang/hi.script.json')), ...wordsOf(read('../fixtures/lang/gu.script.json'))]);
    const voices = await withEnv({ FACTORY_FAKE: undefined, SARVAM_API_KEY: 'sk-test-0123456789abcdef', FACTORY_CONFIG_DIR: mkdtempSync(join(tmpdir(), 'factory-cfg-')), FAKE_SARVAM_WORDS: words, NODE_OPTIONS: `--import ${PRELOAD}` }, () => go(dir, ['voice:hi', 'voice:gu']));
    assert.equal(voices.status, 'done', JSON.stringify(voices));
    assert.equal(calls.tts.length, 20, 'ten lines in each language, one request each');

    // 5. Build and render both, in test mode, which is where the pictures and fonts are local.
    const built = await withEnv({ FACTORY_FAKE: '1' }, () => go(dir, ids.slice(4)));
    assert.equal(built.status, 'done', JSON.stringify(built));

    for (const code of ['hi', 'gu']) {
      const info = await probe(join(dir, `out/final.${code}.mp4`));
      assert.equal(info.width, 1080);
      assert.equal(info.height, 1920);
      assert.ok(info.audio);
      const timing = JSON.parse(readFileSync(join(dir, `cuts/${code}-voice/timing.json`), 'utf8'));
      assert.ok(Math.abs(info.seconds - timing.seconds) < 1.5, `${code}: video ${info.seconds} s, voice ${timing.seconds} s`);
      const build = JSON.parse(readFileSync(join(dir, `cuts/${code}/build.json`), 'utf8'));
      assert.equal(build.shots[1].start, timing.lines[2].start, 'shots follow the new voice');
    }

    // 6. Nothing was drawn again, and nothing more was spoken on a rerun with nothing changed.
    assert.equal(readFileSync(join(dir, 'gen.jsonl'), 'utf8').trim().split('\n').length, generated, 'no picture was generated for Hindi or Gujarati');
    assert.deepEqual(files(join(dir, 'assets')), assetFiles);
    assert.ok(!existsSync(join(dir, 'cuts/hi/assets')) && !existsSync(join(dir, 'cuts/gu/assets')));
    calls.tts.length = 0;
    const logs = [];
    const again = await withEnv({ FACTORY_FAKE: '1' }, () => go(dir, ['voice', 'assets:final', 'build:final', 'render:final', ...ids], logs));
    assert.equal(again.status, 'done');
    assert.deepEqual(logs.filter((l) => !/^skip /.test(l)), []);
    assert.equal(calls.tts.length, 0, 'no TTS request on a rerun');
  } finally {
    restore();
  }
});
