// The look, peaks and style stages end to end through the run engine, with the fake image provider.
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { imageReasons } from '../gates/image.mjs';
import { next } from '../run/runner.mjs';
import { createRun, openRun } from '../run/store.mjs';
import { style as styleShape } from '../run/validate.mjs';
import look from './look.mjs';
import peaks from './peaks.mjs';
import style from './style.mjs';

process.env.FACTORY_FAKE = '1';
const fixture = (n) => fileURLToPath(new URL(`../../test/fixtures/images/${n}`, import.meta.url));
const pick = () => ({
  id: 'pick', kind: 'checkpoint', version: 1, inputs: () => ['frames/peaks.jpg'], outputs: () => ['pick.json'],
  ask: (run) => (run.exists('pick.json') ? null : { message: 'pick one', show: ['frames/peaks.jpg'] }),
});
const stages = () => Object.entries({ look, peaks, pick, style }).map(([id, make]) => ({ id, load: async () => make() }));
const go = (dir) => next(dir, { log: () => {}, stagesFor: () => stages() });

function newRun() {
  const dir = mkdtempSync(join(tmpdir(), 'factory-f4-'));
  createRun(dir, { lang: 'en' });
  const judge = { ranking: ['C01', 'C02', 'C03', 'C09'].map((id) => ({ id, why: 'x' })) };
  writeFileSync(join(dir, 'judge.json'), JSON.stringify(judge));
  writeFileSync(join(dir, 'pool.json'), JSON.stringify(['C01', 'C02', 'C03'].map((id) => ({ id, title: `t ${id}`, world: 'w', device: 'd', hook: 'h', peak: 'p', end: 'e', logline: 'l' }))));
  return dir;
}

test('look asks for one task and the brief names the three concepts', async () => {
  const dir = newRun();
  const r = await go(dir);
  assert.equal(r.status, 'tasks');
  assert.equal(r.stage, 'look');
  assert.equal(r.tasks.length, 1);
  const brief = readFileSync(r.tasks[0].prompt, 'utf8');
  for (const id of ['C01', 'C02', 'C03']) assert.match(brief, new RegExp(id));
  assert.doesNotMatch(brief, /C09/);
});

test('peaks draws three peak frames and a sheet, then the run waits at the pick', async () => {
  const dir = newRun();
  copyFileSync(fixture('look.json'), join(dir, 'look.json'));
  const r = await go(dir);
  assert.equal(r.status, 'checkpoint');
  assert.equal(r.stage, 'pick');
  const run = openRun(dir);
  for (const id of ['C01', 'C02', 'C03']) assert.deepEqual(await imageReasons(run.path(`frames/peak-${id}.png`)), []);
  assert.ok(run.exists('frames/peaks.jpg'));
  assert.equal(run.exists('frames/hook.png'), false);
});

test('after the pick, style draws hook and end with the peak as reference and writes style.json', async () => {
  const dir = newRun();
  copyFileSync(fixture('look.json'), join(dir, 'look.json'));
  await go(dir);
  writeFileSync(join(dir, 'pick.json'), JSON.stringify({ conceptId: 'C02' }));
  const r = await go(dir);
  assert.equal(r.status, 'done');
  const run = openRun(dir);
  for (const f of ['frames/hook.png', 'frames/end.png', 'frames/sheet.jpg']) assert.ok(run.exists(f), f);
  const st = run.json('style.json');
  assert.equal(st.conceptId, 'C02');
  assert.equal(st.ref, 'frames/peak-C02.png');
  assert.deepEqual(styleShape(st, { ids: ['C01', 'C02', 'C03'] }), []);
  const log = readFileSync(run.path('gen.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(log.length, 5);
  assert.ok(log.every((e) => e.provider === 'fake'));
});

test('a second run draws nothing new', async () => {
  const dir = newRun();
  copyFileSync(fixture('look.json'), join(dir, 'look.json'));
  await go(dir);
  writeFileSync(join(dir, 'pick.json'), JSON.stringify({ conceptId: 'C01' }));
  await go(dir);
  const before = readFileSync(join(dir, 'gen.jsonl'), 'utf8');
  assert.equal((await go(dir)).status, 'done');
  assert.equal(readFileSync(join(dir, 'gen.jsonl'), 'utf8'), before);
});
