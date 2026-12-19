import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { currentCut, cut, cutsFor, previousCut } from '../../scripts/run/cuts.mjs';
import { next } from '../../scripts/run/runner.mjs';
import { stagesFor } from '../../scripts/run/stages.mjs';
import { createRun, openRun, withRun } from '../../scripts/run/store.mjs';

const newRun = (extra = {}) => createRun(mkdtempSync(join(tmpdir(), 'factory-cuts-')), { lang: 'en', ...extra });
const queueFix = (run, n) => { run.state.fixes.push({ n, at: 6, shot: 's02', instruction: `fix ${n}` }); run.save(); };
const queueLang = (run, l) => { run.state.langs.push(l); run.save(); };
const ids = (run) => stagesFor(run).map((s) => s.id);

test('a fresh run has a draft and a final cut that share the script and voice', () => {
  const run = newRun();
  assert.deepEqual(cutsFor(run), [
    { id: 'draft', lang: 'en', script: 'script.json', voice: 'cuts/en-voice', dir: 'cuts/draft', shots: 'cuts/draft/shots.json' },
    { id: 'final', lang: 'en', script: 'script.json', voice: 'cuts/en-voice', dir: 'cuts/final', shots: 'cuts/final/shots.json' },
  ]);
  assert.equal(currentCut(run).id, 'final');
});

test('the base voice dir follows brief.lang', () => {
  const run = newRun();
  writeFileSync(run.path('brief.json'), JSON.stringify({ lang: 'hi' }));
  assert.equal(cut(run, 'final').voice, 'cuts/hi-voice');
});

test('fix N starts from the previous cut and the current cut is the last fix', () => {
  const run = newRun();
  queueFix(run, 1);
  queueFix(run, 2);
  assert.equal(cut(run, 'fix-2').shots, 'cuts/fix-2/shots.json');
  assert.equal(previousCut(run, 'fix-1').id, 'final');
  assert.equal(previousCut(run, 'fix-2').id, 'fix-1');
  assert.equal(currentCut(run).id, 'fix-2');
  assert.throws(() => previousCut(run, 'final'), /no previous cut/);
});

test('a language cut has its own script and voice and uses the current cut shots', () => {
  const run = newRun();
  queueLang(run, 'hi');
  assert.deepEqual(cut(run, 'hi'), { id: 'hi', lang: 'hi', script: 'cuts/hi/script.json', voice: 'cuts/hi-voice', dir: 'cuts/hi', shots: 'cuts/final/shots.json' });
  queueFix(run, 1);
  assert.equal(cut(run, 'hi').shots, 'cuts/fix-1/shots.json');
});

test('the base language is never also a language cut', () => {
  const run = newRun();
  queueLang(run, 'en');
  queueLang(run, 'hi');
  queueLang(run, 'hi');
  assert.deepEqual(cutsFor(run).map((c) => c.id), ['draft', 'final', 'hi']);
});

test('an unknown cut id throws', () => assert.throws(() => cut(newRun(), 'fix-9'), /no cut "fix-9"/));

const BASE = ['brief', 'research', 'cliches', 'concepts', 'pool', 'judge', 'look', 'peaks', 'pick', 'style', 'script', 'voice', 'direction',
  'assets:draft', 'build:draft', 'render:draft', 'critique', 'revise', 'assets:final', 'build:final', 'render:final'];

test('the base stage list follows the contract order', () => assert.deepEqual(ids(newRun()), BASE));

test('fix stages follow final, and language stages follow every fix', () => {
  const run = newRun();
  queueLang(run, 'hi');
  queueFix(run, 1);
  queueFix(run, 2);
  assert.deepEqual(ids(run).slice(BASE.length), [
    'fix:1', 'assets:fix-1', 'build:fix-1', 'render:fix-1',
    'fix:2', 'assets:fix-2', 'build:fix-2', 'render:fix-2',
    'translate:hi', 'voice:hi', 'build:hi', 'render:hi',
  ]);
});

test('stage modules load lazily with their cut', async () => {
  const run = newRun();
  queueFix(run, 1);
  const seen = [];
  const list = stagesFor(run, async (module, cut) => { seen.push([module, cut?.id]); return {}; });
  assert.deepEqual(seen, []);
  await list.find((s) => s.id === 'assets:fix-1').load();
  await list.find((s) => s.id === 'voice').load();
  await list.find((s) => s.id === 'brief').load();
  assert.deepEqual(seen, [['assets', 'fix-1'], ['voice', 'draft'], ['brief', undefined]]);
});

// Fake stages with real input and output paths, so the runner decides what reruns.
function fakeLoader(calls) {
  return async (module, c) => {
    const id = module === 'fix' ? `fix:${c.id.slice(4)}` : c ? `${module}:${c.id}` : module;
    const spec = {
      fix: { inputs: [previousShots(c)], outputs: [c?.shots] },
      revise: { inputs: [], outputs: [c?.shots] },
      translate: { inputs: ['script.json'], outputs: [c?.script] },
      build: { inputs: [c?.shots, c?.script ?? 'script.json'], outputs: [`${c?.dir}/build.txt`] },
      render: { inputs: [`${c?.dir}/build.txt`], outputs: [`${c?.dir}/render.txt`] },
    }[module] ?? { inputs: [], outputs: [`done/${id.replace(':', '-')}`] };
    return {
      id, kind: 'script', version: 1, inputs: () => spec.inputs, outputs: () => spec.outputs,
      run(run) {
        calls.push(id);
        run.write(spec.outputs[0], spec.inputs.map((i) => (run.exists(i) ? run.read(i) : i)).join('+') + `|${id}`);
        if (module === 'script') run.write('script.json', '{}');
      },
    };
  };
  function previousShots(c) { return c ? previousOf(c.id) : null; }
  function previousOf(id) { const n = Number(id.split('-')[1]); return n > 1 ? `cuts/fix-${n - 1}/shots.json` : 'cuts/final/shots.json'; }
}

const step = async (run, calls) => {  // run only supplies the folder
  calls.length = 0;
  const r = await next(run.dir, { log: () => {}, stagesFor: (r2) => stagesFor(r2, fakeLoader(calls)) });
  assert.equal(r.status, 'done', JSON.stringify(r));
  return [...calls];
};

test('a language queued before a later fix picks the fix up and does not retranslate', async () => {
  const run = newRun();
  const calls = [];
  // Like fix.mjs and lang.mjs, queue through a freshly opened run so the stage records survive.
  const queue = (fn) => withRun(run.dir, (r) => fn(r));
  const read = (rel) => openRun(run.dir).read(rel);
  await step(run, calls);

  await queue((r) => queueLang(r, 'hi'));
  assert.deepEqual(await step(run, calls), ['translate:hi', 'voice:hi', 'build:hi', 'render:hi']);
  assert.ok(read('cuts/hi/build.txt').includes('|revise:final'));

  await queue((r) => queueFix(r, 1));
  assert.deepEqual(await step(run, calls), ['fix:1', 'assets:fix-1', 'build:fix-1', 'render:fix-1', 'build:hi', 'render:hi']);
  assert.ok(read('cuts/hi/build.txt').includes('|fix:1'), 'the Hindi build reads the fixed shots');

  await queue((r) => queueLang(r, 'gu'));
  assert.deepEqual(await step(run, calls), ['translate:gu', 'voice:gu', 'build:gu', 'render:gu']);

  await queue((r) => queueFix(r, 2));
  assert.deepEqual(await step(run, calls), ['fix:2', 'assets:fix-2', 'build:fix-2', 'render:fix-2', 'build:hi', 'render:hi', 'build:gu', 'render:gu']);
  assert.ok(read('cuts/gu/build.txt').includes('|fix:2'));

  assert.deepEqual(await step(run, calls), [], 'nothing left to do');
});
