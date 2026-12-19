import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkDrift } from '../gates/drift.mjs';
import { imageReasons } from '../gates/image.mjs';
import { ownPicture, sessionOf } from './codex.mjs';
import { runJobs } from './jobs.mjs';
import { ImageFailed, makeImage } from './make.mjs';
import { framePrompt, layerPrompt, withReasons } from './prompts.mjs';
import { pickProvider, SETUP_HELP } from './providers.mjs';
import { findImage } from './gemini.mjs';

process.env.FACTORY_FAKE = '1';
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const tmp = () => mkdtempSync(join(tmpdir(), 'factory-img-'));

test('FACTORY_FAKE picks the fake provider and a forced name is checked', async () => {
  assert.equal(await pickProvider({ FACTORY_FAKE: '1' }), 'fake');
  await assert.rejects(pickProvider({ FACTORY_IMAGE_PROVIDER: 'dalle' }), /codex, agy, gemini, openrouter, or fake/);
  assert.equal(await pickProvider({ FACTORY_IMAGE_PROVIDER: 'gemini' }), 'gemini');
});

test('with neither provider the call fails with the doctor message and writes nothing', () => {
  const dir = tmp();
  const script = `
    import { mkdirSync, existsSync } from 'node:fs';
    import peaks from ${JSON.stringify(here('../stages/peaks.mjs'))};
    import { createRun } from ${JSON.stringify(here('../run/store.mjs'))};
    const run = createRun(${JSON.stringify(dir)}, {});
    run.write('look.json', { looks: [{ conceptId: 'C01', peak: 'x' }] });
    try { await peaks().run(run, { deadline: Infinity, log() {} }); console.log('NO ERROR'); }
    catch (e) { console.log(e.message); }
    console.log(existsSync(run.path('frames')) ? 'FRAMES WRITTEN' : 'nothing written');
  `;
  const nodeDir = dirname(process.execPath);
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    env: { PATH: `${nodeDir}:/usr/bin:/bin`, FACTORY_CONFIG_DIR: tmp(), HOME: tmp() },
    encoding: 'utf8',
  });
  assert.ok(out.includes(SETUP_HELP), out);
  assert.match(out, /nothing written/);
});

test('findImage locates image bytes anywhere in a reply and ignores short strings', () => {
  const data = 'A'.repeat(2000);
  assert.equal(findImage({ outputs: [{ type: 'image', data }] }), data);
  assert.equal(findImage({ candidates: [{ content: { parts: [{ inlineData: { data } }] } }] }), data);
  assert.equal(findImage({ outputs: [{ type: 'text', data: 'hello' }] }), null);
});

test('prompts always forbid text and a layer prompt names the key colour', () => {
  const look = { style: 'linocut', palette: ['#111111'], peak: 'a dial', hook: 'a hand', end: 'a crowd' };
  for (const k of ['peak', 'hook', 'end']) assert.match(framePrompt(k, look, k !== 'peak'), /NO text/);
  assert.doesNotMatch(framePrompt('peak', look, false), /style reference/);
  assert.match(framePrompt('hook', look, true), /style reference/);
  assert.match(layerPrompt({ scene: 's', key: 'magenta' }, { isolate: 'the hand' }, look), /#FF00FF/);
  assert.match(withReasons('P', ['too dark']), /too dark/);
});

test('runJobs runs jobs after their dependencies and skips done jobs', async () => {
  const order = [];
  const job = (id, deps = [], done = false) => ({ id, deps, done, run: async () => { order.push(id); } });
  await runJobs([job('b', ['a']), job('a'), job('c', ['a']), job('d', [], true)], { concurrency: 2 });
  assert.equal(order[0], 'a');
  assert.deepEqual([...order].sort(), ['a', 'b', 'c']);
});

test('runJobs past its deadline starts one job and reports what is left', async () => {
  const ran = [];
  const jobs = ['a', 'b', 'c'].map((id) => ({ id, deps: [], done: false, run: async () => { ran.push(id); } }));
  const { left } = await runJobs(jobs, { concurrency: 1, deadline: Date.now() - 1 });
  assert.equal(ran.length, 1);
  assert.equal(left, 2);
});

test('runJobs lets running jobs finish when one fails, then throws', async () => {
  const done = [];
  const jobs = [
    { id: 'a', deps: [], done: false, run: async () => { throw new Error('boom'); } },
    { id: 'b', deps: [], done: false, run: async () => { await new Promise((r) => setTimeout(r, 30)); done.push('b'); } },
  ];
  await assert.rejects(runJobs(jobs, { concurrency: 2 }), /boom/);
  assert.deepEqual(done, ['b']);
});

test('makeImage regenerates once when the check fails, and records the attempts', async () => {
  const dir = tmp();
  let calls = 0;
  const r = await makeImage({
    prompt: 'TASK: pose\nSCENE: a table', out: join(dir, 'p.png'), label: 'pose test', provider: 'fake', logFile: join(dir, 'gen.jsonl'),
    check: async () => (++calls === 1 ? ['the camera moved'] : []),
  });
  assert.equal(r.attempts, 2);
  assert.deepEqual(await imageReasons(join(dir, 'p.png')), []);
  assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith('.part-')), []);
  assert.equal(JSON.parse(readFileSync(join(dir, 'gen.jsonl'), 'utf8')).attempts, 2);
});

test('makeImage gives up after three tries with the reasons and leaves no file', async () => {
  const dir = tmp();
  await assert.rejects(
    makeImage({ prompt: 'TASK: pose', out: join(dir, 'p.png'), label: 'pose test', provider: 'fake', check: async () => ['still wrong'] }),
    (e) => e instanceof ImageFailed && /still wrong/.test(e.message),
  );
  assert.equal(existsSync(join(dir, 'p.png')), false);
  assert.deepEqual(readdirSync(dir), []);
});

// Lane 5 in miniature: the real drift gate on the hook test's pose 11, feeding the regeneration.
test('the stage rule: a drifting pose is rejected, regenerated once, and the retry passes', async () => {
  const fx = (n) => here(`../../test/fixtures/images/pose-${n}.jpg`);
  const dir = tmp();
  const seq = [fx('11'), fx('12')];
  let n = 0;
  const r = await makeImage({
    prompt: 'TASK: pose', out: join(dir, 'p.png'), label: 'pose 11', provider: 'fake',
    check: () => checkDrift(fx('01'), seq[n++]),
  });
  assert.equal(r.attempts, 2);
  assert.equal(n, 2);
});

test('the session id is read from the codex header', () => {
  const header = 'OpenAI Codex v0.171.0\n--------\nworkdir: /tmp/x\nsession id: 01a28ea3-3998-7872-ae14-f58ad008fd9e\n--------\nuser\n';
  assert.equal(sessionOf(header), '01a28ea3-3998-7872-ae14-f58ad008fd9e');
  assert.equal(sessionOf('no header here'), null);
});

test('a codex job gets its own picture, never one a parallel session made', async () => {
  const fx = (n) => here(`../../test/fixtures/images/pose-${n}.jpg`);
  const store = tmp();
  const dir = tmp();
  for (const s of ['mine', 'other']) mkdirSync(join(store, s));
  copyFileSync(fx('01'), join(store, 'other', 'a.jpg'));
  copyFileSync(fx('01'), join(dir, 'image.jpg')); // the model copied the neighbour's picture
  const ask = () => ownPicture({ dir, session: 'mine', startedAt: 0, refHashes: new Set(), store });
  assert.deepEqual(await ask(), { file: null, foreign: true });
  copyFileSync(fx('12'), join(store, 'mine', 'b.jpg'));
  assert.equal((await ask()).file, join(store, 'mine', 'b.jpg'));
});

test('a codex that keeps no session folder still delivers the picture in the job folder', async () => {
  const dir = tmp();
  copyFileSync(here('../../test/fixtures/images/pose-12.jpg'), join(dir, 'image.jpg'));
  const got = await ownPicture({ dir, session: null, startedAt: 0, refHashes: new Set(), store: join(dir, 'none') });
  assert.equal(got.file, join(dir, 'image.jpg'));
});
