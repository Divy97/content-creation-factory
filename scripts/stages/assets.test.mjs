import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { imageReasons } from '../gates/image.mjs';
import { checkKeyed } from '../gates/key.mjs';
import { createRun, openRun } from '../run/store.mjs';
import assets, { planAssets } from './assets.mjs';
import { withoutBaked } from './build.mjs';

process.env.FACTORY_FAKE = '1';
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const SHOTS = JSON.parse(readFileSync(here('../../test/fixtures/run/shots.json'), 'utf8'));
const cut = { id: 'draft', shots: 'cuts/draft/shots.json', dir: 'cuts/draft' };

// A run holding a shot list, a style and a reference frame, as the stages before assets leave it.
async function newRun() {
  const dir = mkdtempSync(join(tmpdir(), 'factory-assets-'));
  createRun(dir, { lang: 'en' });
  const run = openRun(dir);
  mkdirSync(join(dir, 'frames'), { recursive: true });
  mkdirSync(join(dir, 'cuts/draft'), { recursive: true });
  await (await import('../images/fake.mjs')).generate({ prompt: 'TASK: peak\nSTYLE: linocut', out: join(dir, 'frames/peak-C01.png') });
  copyFileSync(here('../../test/fixtures/run/style.json'), join(dir, 'style.json'));
  writeFileSync(join(dir, cut.shots), JSON.stringify(SHOTS));
  return run;
}
const lines = (run) => (existsSync(run.path('gen.jsonl')) ? readFileSync(run.path('gen.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
const ctl = (deadline = Infinity) => ({ deadline, log: () => {} });

test('the plan has one keyframe per shot, a plate and layers, poses, and a bare keyframe for data', () => {
  const style = { style: 'linocut', palette: ['#000000'] };
  const kinds = (shot) => planAssets([shot], style, 'ref').map((j) => j.kind).sort().join(',');
  assert.equal(kinds(SHOTS.shots[0]), 'keyframe,layer,plate');
  assert.equal(kinds(SHOTS.shots[1]), 'keyframe,pose,pose,pose,pose,pose');
  assert.equal(kinds(SHOTS.shots[2]), 'keyframe');
});

test('a layer job needs its keyframe first and every prompt forbids text', () => {
  const jobs = planAssets([SHOTS.shots[0]], { style: 'linocut', palette: [] }, 'ref');
  const kf = jobs.find((j) => j.kind === 'keyframe');
  const layers = jobs.filter((x) => x.kind === 'layer');
  for (const j of jobs.filter((x) => x.kind === 'layer')) assert.deepEqual(j.deps, [kf.id]);
  // The plate is judged against the layers' silhouettes, so it waits for them too.
  assert.deepEqual(jobs.find((x) => x.kind === 'plate').deps, [kf.id, ...layers.map((l) => l.id)]);
  for (const j of jobs) assert.match(j.prompt, /NO text/);
});

test('the stage makes every asset and assets.json maps each key to a real file', async () => {
  const run = await newRun();
  const stage = assets(cut);
  await stage.run(run, ctl());
  assert.deepEqual(await stage.gate(run), []);
  const map = run.json('cuts/draft/assets.json');
  for (const k of ['s01.keyframe', 's01.plate', 's01.layer.dial', 's02.keyframe', 's02.pose.p1', 's02.pose.p5', 's03.keyframe']) assert.ok(map[k], k);
  assert.equal(Object.keys(map).length, 10);
  assert.deepEqual(await checkKeyed(run.path(map['s01.layer.dial']), 'green'), []);
});

test('four images made in parallel are four different files', async () => {
  const run = await newRun();
  await assets(cut).run(run, ctl());
  const map = run.json('cuts/draft/assets.json');
  const poses = Object.entries(map).filter(([k]) => k.startsWith('s02.pose.')).map(([, f]) => f);
  const bytes = poses.map((f) => readFileSync(run.path(f)).toString('base64'));
  assert.equal(new Set(poses).size, poses.length);
  assert.equal(new Set(bytes).size, bytes.length);
});

test('a stage stopped part way makes only the missing images on the next call', async () => {
  const run = await newRun();
  const stage = assets(cut);
  // A deadline in the past lets exactly one image start per call, like a run killed early.
  const first = await stage.run(run, ctl(Date.now() - 1));
  assert.match(first.more, /images left/);
  const made = lines(run).length;
  assert.equal(made, 1);
  const second = await stage.run(run, ctl(Date.now() - 1));
  assert.equal(lines(run).length, 2);
  assert.ok(second.more);
  const rest = await stage.run(run, ctl());
  assert.equal(rest, undefined);
  assert.equal(lines(run).length, 10, 'ten images in all, none made twice');
  assert.equal(new Set(lines(run).map((l) => l.out)).size, 10);
  await stage.run(run, ctl());
  assert.equal(lines(run).length, 10, 'a finished stage makes nothing');
});

test('a changed pose prompt makes one new image and leaves the rest', async () => {
  const run = await newRun();
  const stage = assets(cut);
  await stage.run(run, ctl());
  const shots = structuredClone(SHOTS);
  shots.shots[1].poses[2].prompt = 'a very different crowd';
  writeFileSync(run.path(cut.shots), JSON.stringify(shots));
  await stage.run(run, ctl());
  assert.equal(lines(run).length, 11);
});

test('the gate names a missing file', async () => {
  const run = await newRun();
  const stage = assets(cut);
  await stage.run(run, ctl());
  const map = run.json('cuts/draft/assets.json');
  writeFileSync(run.path(map['s03.keyframe']), 'not an image');
  assert.match((await stage.gate(run)).join('\n'), /not a decodable image/);
});

test('a baked layer has no job, and a shot with every layer baked uses its keyframe as the plate', () => {
  const style = { style: 'linocut', palette: [] };
  const shot = SHOTS.shots[0];
  const layer = planAssets([shot], style, 'ref').find((j) => j.kind === 'layer');
  const jobs = planAssets([shot], style, 'ref', new Set([layer.id]));
  assert.deepEqual(jobs.map((j) => j.kind), ['keyframe']);
  assert.deepEqual(jobs[0].aliases, [`${shot.id}.plate`]);
});

test('a plate that keeps showing its layer bakes the layer in and the stage still finishes', async () => {
  const run = await newRun();
  const shots = structuredClone(SHOTS);
  shots.shots[0].scene = `${shots.shots[0].scene} KEEP-SUBJECT`;
  writeFileSync(run.path(cut.shots), JSON.stringify(shots));
  const stage = assets(cut);
  assert.equal(await stage.run(run, ctl()), undefined);
  assert.deepEqual(await stage.gate(run), []);
  const map = run.json('cuts/draft/assets.json');
  assert.equal(map['s01.plate'], map['s01.keyframe']);
  assert.equal(map['s01.layer.dial'], undefined);
  assert.deepEqual(run.json('cuts/draft/baked.json'), ['s01.layer.dial']);
  assert.equal(run.json('assets/baked.json').length, 1);
  // A second run, as for the final cut, does not try the plate again.
  const before = lines(run).length;
  await stage.run(run, ctl());
  assert.equal(lines(run).length, before);
});

test('the build drops baked layers and keeps the rest', () => {
  const shots = [{ id: 's01', layers: [{ id: 'a' }, { id: 'b' }] }, { id: 's02', technique: 'data' }];
  assert.deepEqual(withoutBaked(shots, ['s01.layer.a']), [{ id: 's01', layers: [{ id: 'b' }] }, { id: 's02', technique: 'data' }]);
});
