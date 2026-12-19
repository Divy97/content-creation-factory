// The voice stage for a Hindi and a Gujarati cut, through the real Sarvam module, with a stand-in for api.sarvam.ai.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { next } from '../../scripts/run/runner.mjs';
import { createRun, openRun } from '../../scripts/run/store.mjs';
import voiceStage from '../../scripts/stages/voice.mjs';
import { fakeLine } from '../../scripts/voice/fake.mjs';
import { calls, installFakeSarvam, wordsOf } from './fake-sarvam.mjs';

// The fake provider is for English and test mode. These tests exercise the real Sarvam provider.
delete process.env.FACTORY_FAKE;
process.env.SARVAM_API_KEY = 'sk-test-0123456789abcdef';
process.env.FACTORY_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'factory-lang-'));
installFakeSarvam();
const PRELOAD = fileURLToPath(new URL('./fake-sarvam.mjs', import.meta.url));

const fixture = (name) => JSON.parse(readFileSync(new URL(`../fixtures/lang/${name}`, import.meta.url), 'utf8'));
const brief = { topic: 'delimitation bill 2026 India', proposition: 'p', audience: 'a', lang: 'en', seconds: 44, angle: 'x', sourceUrls: [] };
const cutOf = (lang) => ({ id: lang, lang, script: `cuts/${lang}/script.json`, voice: `cuts/${lang}-voice`, dir: `cuts/${lang}`, shots: 'cuts/final/shots.json' });

function newRun(lang, script = fixture(`${lang}.script.json`)) {
  const dir = mkdtempSync(join(tmpdir(), 'factory-lang-run-'));
  createRun(dir, { lang: 'en' });
  mkdirSync(join(dir, `cuts/${lang}`), { recursive: true });
  writeFileSync(join(dir, 'brief.json'), JSON.stringify(brief));
  writeFileSync(join(dir, `cuts/${lang}/script.json`), JSON.stringify(script));
  return dir;
}

/** Speech to text runs in a child process, so it gets the stand-in through NODE_OPTIONS and the script words through the environment. */
async function go(dir, lang, logs = []) {
  const script = JSON.parse(readFileSync(join(dir, `cuts/${lang}/script.json`), 'utf8'));
  process.env.FAKE_SARVAM_WORDS = JSON.stringify(wordsOf(script));
  process.env.NODE_OPTIONS = `--import ${PRELOAD}`;
  try {
    return await next(dir, { log: (s) => logs.push(s), stagesFor: () => [{ id: `voice:${lang}`, load: async () => voiceStage(cutOf(lang)) }] });
  } finally {
    delete process.env.FAKE_SARVAM_WORDS;
    delete process.env.NODE_OPTIONS;
  }
}
const json = (dir, rel) => JSON.parse(readFileSync(join(dir, rel), 'utf8'));

for (const [lang, code, speaker] of [['hi', 'hi-IN', 'shubh'], ['gu', 'gu-IN', 'ratan']]) {
  test(`${lang}: the stage voices the script with Sarvam and times every word within 150 ms`, async () => {
    const dir = newRun(lang);
    calls.tts.length = 0;
    const r = await go(dir, lang);
    assert.equal(r.status, 'done', JSON.stringify(r));
    assert.equal(calls.tts.length, 10, 'one request per line');
    assert.ok(calls.tts.every((b) => b.language_code === code && b.speaker === speaker));
    const report = json(dir, `cuts/${lang}-voice/voice.json`);
    assert.equal(report.voice, 'sarvam');
    assert.ok(report.lines.every((l) => l.asr >= 0.85));
    const timing = json(dir, `cuts/${lang}-voice/timing.json`);
    const script = fixture(`${lang}.script.json`);
    assert.equal(timing.lines.length, 10);
    let checked = 0;
    timing.lines.forEach((l, i) => {
      assert.equal(l.words.map((w) => w.w).join(' '), script.lines[i].text);
      const truth = fakeLine(script.lines[i].text).words;
      l.words.forEach((w, k) => {
        const want = l.start + (truth[k].s - truth[0].s);
        assert.ok(Math.abs(w.s - want) <= 0.15, `${l.id} word ${k} "${w.w}" starts ${w.s}, expected ${want.toFixed(3)}`);
        checked++;
      });
    });
    assert.ok(checked > 80);
  });
}

test('a rerun with nothing changed in the script sends no voice request', async () => {
  const dir = newRun('hi');
  await go(dir, 'hi');
  calls.tts.length = 0;
  // The brief is an input of the stage, so a change to it runs the stage again.
  writeFileSync(join(dir, 'brief.json'), JSON.stringify({ ...brief, seconds: 45 }));
  const logs = [];
  const r = await go(dir, 'hi', logs);
  assert.equal(r.status, 'done');
  assert.equal(calls.tts.length, 0, 'no text to speech request');
  assert.ok(logs.includes('  10 of 10 lines were cached'), logs.join('\n'));
  assert.equal(openRun(dir).state.voice.hi.made, 0);
});

test('editing one line sends one voice request, for that line', async () => {
  const dir = newRun('hi');
  await go(dir, 'hi');
  const script = fixture('hi.script.json');
  script.lines[3].text = 'आज औसत सांसद करीब 25 लाख लोगों की बात उठाता है।';
  writeFileSync(join(dir, 'cuts/hi/script.json'), JSON.stringify(script));
  calls.tts.length = 0;
  const r = await go(dir, 'hi');
  assert.equal(r.status, 'done', JSON.stringify(r));
  assert.deepEqual(calls.tts.map((b) => b.text), [script.lines[3].text]);
  assert.equal(json(dir, 'cuts/hi-voice/voice.json').made, 1);
});

test('without a Sarvam key the stage stops with the setup command and makes no request', async () => {
  const dir = newRun('gu');
  const key = process.env.SARVAM_API_KEY;
  delete process.env.SARVAM_API_KEY;
  calls.tts.length = 0;
  try {
    const r = await go(dir, 'gu');
    assert.equal(r.status, 'failed');
    assert.match(r.errors[0], /SARVAM_API_KEY is missing/);
    assert.match(r.errors[0], /setup-key\.mjs" SARVAM_API_KEY/);
    assert.equal(calls.tts.length, 0);
    assert.equal(existsSync(join(dir, 'cuts/gu-voice/vo.wav')), false);
  } finally {
    process.env.SARVAM_API_KEY = key;
  }
});
