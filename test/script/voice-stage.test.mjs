import assert from 'node:assert/strict';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { next } from '../../scripts/run/runner.mjs';
import { openRun } from '../../scripts/run/store.mjs';
import voiceStage from '../../scripts/stages/voice.mjs';
import { fakeLine } from '../../scripts/voice/fake.mjs';
import { duration } from '../../scripts/voice/mix.mjs';
import { clone, fixture, newRun } from './helpers.mjs';

process.env.FACTORY_FAKE = '1';

const cut = { id: 'draft', lang: 'en', script: 'script.json', voice: 'cuts/en-voice', dir: 'cuts/draft', shots: 'cuts/draft/shots.json' };
const go = (dir, logs = []) => next(dir, { log: (s) => logs.push(s), stagesFor: () => [{ id: 'voice', load: async () => voiceStage(cut) }] });
const json = (dir, rel) => JSON.parse(openRun(dir).read(rel));

test('the voice stage writes vo.wav, timing.json and voice.json, and reports its length', async () => {
  const dir = newRun();
  const logs = [];
  const r = await go(dir, logs);
  assert.equal(r.status, 'done', JSON.stringify(r));
  assert.ok(logs.some((l) => /^voice done, \d+\.\d s$/.test(l)));
  const timing = json(dir, 'cuts/en-voice/timing.json');
  const wav = duration(join(dir, 'cuts/en-voice/vo.wav'));
  assert.ok(Math.abs(wav - timing.seconds) < 0.05);
  assert.ok(timing.seconds >= 30 && timing.seconds <= 60, `${timing.seconds} s`);
  const report = json(dir, 'cuts/en-voice/voice.json');
  assert.ok(report.lines.every((l) => l.asr >= 0.85));
  assert.ok(Math.abs(report.lufs + 16) < 1, `loudness ${report.lufs}`);
  assert.ok(report.truePeak <= -1.4);
  assert.equal(openRun(dir).state.voice.draft.made, 10);
});

test('every word starts where the fake voice said it, within 120 ms', async () => {
  const dir = newRun();
  await go(dir);
  const script = fixture.script();
  const timing = json(dir, 'cuts/en-voice/timing.json');
  timing.lines.forEach((l, i) => {
    const truth = fakeLine(script.lines[i].text).words;
    l.words.forEach((w, k) => {
      const want = l.start + (truth[k].s - truth[0].s);
      assert.ok(Math.abs(w.s - want) <= 0.12, `${l.id} word ${k} "${w.w}" starts ${w.s}, expected ${want.toFixed(3)}`);
    });
  });
});

test('lines keep their order, never overlap, and carry the script words', async () => {
  const dir = newRun();
  await go(dir);
  const timing = json(dir, 'cuts/en-voice/timing.json');
  const script = fixture.script();
  assert.deepEqual(timing.lines.map((l) => l.id), script.lines.map((l) => l.id));
  timing.lines.forEach((l, i) => {
    if (i) assert.ok(l.start >= timing.lines[i - 1].end);
    assert.equal(l.words.map((w) => w.w).join(' '), script.lines[i].text);
  });
});

test('the first make speaks all lines in one request and cuts the take into lines', async () => {
  const dir = newRun();
  const logs = [];
  await go(dir, logs);
  assert.equal(logs.filter((l) => /speaking/.test(l)).length, 1);
  assert.ok(logs.includes('  0 of 10 lines were cached'));
  assert.equal(readdirSync(join(dir, 'cuts/en-voice/lines')).length, 10);
  assert.equal(existsSync(join(dir, 'cuts/en-voice/take.tmp.wav')), false);
});

test('a second run with nothing changed skips the stage and makes no voice', async () => {
  const dir = newRun();
  await go(dir);
  const logs = [];
  await go(dir, logs);
  assert.deepEqual(logs, ['skip voice']);
});

test('editing one line makes only that line again', async () => {
  const dir = newRun();
  await go(dir);
  const script = clone(fixture.script());
  script.lines[3].text = 'Today, the average MP speaks for about twenty five lakh people.';
  writeFileSync(join(dir, 'script.json'), JSON.stringify(script));
  const logs = [];
  const r = await go(dir, logs);
  assert.equal(r.status, 'done');
  assert.deepEqual(logs.filter((l) => /speaking/.test(l)), ['  speaking l4']);
  assert.ok(logs.includes('  9 of 10 lines were cached'));
  assert.equal(json(dir, 'cuts/en-voice/voice.json').made, 1);
  assert.ok(readdirSync(join(dir, '.stale')).length > 0, 'the old voice went to .stale');
});

test('the brief seconds is only a guide: a voice far from it still passes', async () => {
  const dir = newRun({ 'brief.json': { ...fixture.brief(), seconds: 120 } });
  assert.equal((await go(dir)).status, 'done');
});

test('a voice shorter than 25 s fails with the bounds', async () => {
  const script = clone(fixture.script());
  script.lines = script.lines.slice(0, 3);
  const dir = newRun({ 'script.json': script });
  const r = await go(dir);
  assert.equal(r.status, 'failed');
  assert.match(r.errors.join(' '), /the voice lasts \d+(\.\d+)? s, a video needs 25 to 120 s/);
});

test('a language the voice cannot speak fails with a plain reason, outside test mode', async () => {
  delete process.env.FACTORY_FAKE;
  try {
    const dir = newRun();
    const hi = { ...cut, id: 'hi', lang: 'hi', voice: 'cuts/hi-voice' };
    const r = await next(dir, { log: () => {}, stagesFor: () => [{ id: 'voice:hi', load: async () => voiceStage(hi) }] });
    assert.equal(r.status, 'failed');
    assert.match(r.errors[0], /Sarvam voice speaks Hindi and Gujarati/);
    assert.equal(existsSync(join(dir, 'cuts/hi-voice/vo.wav')), false);
  } finally {
    process.env.FACTORY_FAKE = '1';
  }
});

test('the gate fails a line the recogniser mostly missed, and forgives a single missed word', async () => {
  const dir = newRun();
  await go(dir);
  const run = openRun(dir);
  const stage = voiceStage(cut);
  const report = run.json('cuts/en-voice/voice.json');
  const set = (id, asr, missed) => Object.assign(report.lines.find((l) => l.id === id), { asr, missed });
  set('l8', 0.83, 1);
  run.write('cuts/en-voice/voice.json', report);
  assert.deepEqual(stage.gate(run), []);
  set('l8', 0.67, 2);
  run.write('cuts/en-voice/voice.json', report);
  assert.match(stage.gate(run).join(' '), /^l8: the recogniser heard 67% of its words/);
});
