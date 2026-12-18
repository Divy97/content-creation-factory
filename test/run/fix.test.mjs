import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { before, test } from 'node:test';
import fix, { mmss, parseTime, shotAt } from '../../scripts/run/fix.mjs';
import { cut } from '../../scripts/run/cuts.mjs';
import { next } from '../../scripts/run/runner.mjs';
import { stagesFor } from '../../scripts/run/stages.mjs';
import { createRun, withRun } from '../../scripts/run/store.mjs';
import fixStage from '../../scripts/stages/fix.mjs';
import { exec } from '../../scripts/scene/media.mjs';
import { hyperframesReady, miniRun, MINI_SHOTS, MINI_STYLE, picture } from '../scene/helpers.mjs';

process.env.FACTORY_FAKE = '1';
const SPANS = [{ id: 's01', start: 0, end: 4.6 }, { id: 's02', start: 4.6, end: 9.2 }, { id: 's03', start: 9.2, end: 12 }];

test('parseTime reads m:ss, h:mm:ss, seconds and a trailing s, and refuses the rest', () => {
  assert.equal(parseTime('0:06'), 6);
  assert.equal(parseTime('1:02.5'), 62.5);
  assert.equal(parseTime('1:02:03'), 3723);
  assert.equal(parseTime('6'), 6);
  assert.equal(parseTime('6.5'), 6.5);
  assert.equal(parseTime(' 6s '), 6);
  for (const bad of ['', 'soon', '-3', '1:75', '0:6:', '1:2:3:4', '6 seconds']) assert.equal(parseTime(bad), null, bad);
  assert.equal(mmss(75.4), '1:15');
});

test('shotAt picks the shot on screen and gives a cut to the shot that starts there', () => {
  assert.equal(shotAt(SPANS, 0).id, 's01');
  assert.equal(shotAt(SPANS, 6).id, 's02');
  assert.match(shotAt(SPANS, 6).why, /0:06 is inside s02 \(0:05 to 0:09\)/);
  const cutPoint = shotAt(SPANS, 4.6);
  assert.equal(cutPoint.id, 's02');
  assert.match(cutPoint.why, /exactly where s02 starts and s01 ends/);
  assert.equal(shotAt(SPANS, 4.5999).id, 's01');
  assert.equal(shotAt(SPANS, 11.99).id, 's03');
  assert.equal(shotAt(SPANS, 12), null);
  assert.equal(shotAt(SPANS, 99), null);
});

// A run that looks finished, with no media work done.
function finishedRun() {
  const run = createRun(mkdtempSync(join(tmpdir(), 'factory-fix-')), { lang: 'en' });
  run.write('cuts/final/build.json', { seconds: 12, shots: SPANS.map((s) => ({ ...s, technique: 'layers' })) });
  run.write('out/final.mp4', 'the video as it is');
  run.state.stages['render:final'] = { done: true };
  run.save();
  return run;
}

test('a fix inside a shot queues that shot and keeps the old video as final.<n>.mp4', async () => {
  const run = finishedRun();
  const res = await fix(run, ['0:06', 'make', 'the tear', 'bigger']);
  assert.equal(res.error, undefined);
  assert.equal(res.shot, 's02');
  assert.deepEqual(res.span, [4.6, 9.2]);
  assert.match(res.message, /shot s02 \(0:05 to 0:09\)/);
  assert.deepEqual(run.state.fixes, [{ n: 1, at: 6, shot: 's02', instruction: 'make the tear bigger' }]);
  assert.equal(JSON.parse(readFileSync(run.path('run.json'), 'utf8')).fixes.length, 1, 'saved');
  assert.equal(run.json('cuts/fix-1/fix.json').instruction, 'make the tear bigger');
  assert.equal(readFileSync(run.path('out/final.1.mp4'), 'utf8'), 'the video as it is');
});

test('a time on a cut goes to the shot that starts there, and says so', async () => {
  const run = finishedRun();
  const res = await fix(run, ['4.6', 'x']);
  assert.equal(res.shot, 's02');
  assert.match(res.why, /exactly where s02 starts and s01 ends/);
});

test('a time past the end names the length and changes nothing', async () => {
  const run = finishedRun();
  for (const t of ['0:12', '0:20', '12']) {
    const res = await fix(run, [t, 'x']);
    assert.match(res.error, /past the end\. The video is 12 s long/, t);
    assert.equal(res.seconds, 12);
  }
  assert.deepEqual(run.state.fixes, []);
  assert.ok(!existsSync(run.path('out/final.1.mp4')));
  assert.ok(!existsSync(run.path('cuts/fix-1')));
});

test('a bad time, a missing instruction, or an unfinished video changes nothing', async () => {
  const run = finishedRun();
  assert.match((await fix(run, ['soon', 'x'])).error, /not a time/);
  assert.match((await fix(run, ['0:06', '  '])).error, /usage/);
  assert.match((await fix(run, [])).error, /usage/);
  const bare = createRun(mkdtempSync(join(tmpdir(), 'factory-fix-')), { lang: 'en' });
  assert.match((await fix(bare, ['0:06', 'x'])).error, /no finished video/);
  assert.deepEqual(run.state.fixes, []);
});

test('a second fix waits until the first one has rendered', async () => {
  const run = finishedRun();
  await fix(run, ['0:06', 'first']);
  const blocked = await fix(run, ['0:01', 'second']);
  assert.match(blocked.error, /Fix 1 .* is not finished/);
  assert.equal(run.state.fixes.length, 1);
  // The first fix renders: its build file exists, its render stage is done, and out/final.mp4 is new.
  run.write('cuts/fix-1/build.json', { seconds: 12, shots: SPANS.map((s) => ({ ...s, technique: 'layers' })) });
  run.write('out/final.mp4', 'after fix one');
  run.state.stages['render:fix-1'] = { done: true };
  const again = await fix(run, ['0:01', 'second']);
  assert.equal(again.fix, 2);
  assert.equal(again.shot, 's01');
  assert.equal(readFileSync(run.path('out/final.2.mp4'), 'utf8'), 'after fix one');
  assert.equal(readFileSync(run.path('out/final.1.mp4'), 'utf8'), 'the video as it is');
});

// The stage, on its own: only the asked shot may differ, whatever the agent wrote.
test('the fix stage puts the other shots back, keeps the lines, and refuses an unchanged shot', async () => {
  const run = await miniRun();
  run.write('cuts/final/shots.json', MINI_SHOTS);
  run.write('cuts/final/build.json', { seconds: 9, shots: [{ id: 's01', start: 0, end: 4.6, technique: 'layers' }, { id: 's02', start: 4.6, end: 9, technique: 'data' }] });
  run.write('out/final.mp4', 'v');
  run.state.stages['render:final'] = { done: true };
  run.save();
  await fix(run, ['1', 'a slower push']);
  const stage = fixStage(cut(run, 'fix-1'));

  const [task] = stage.tasks(run);
  assert.deepEqual(task.out, ['cuts/fix-1/shots.json']);
  assert.ok(task.brief.includes('a slower push') && task.brief.includes(run.path('cuts/final/shots.json')));
  assert.ok(!/\{\{\w+\}\}/.test(task.brief));

  const asked = structuredClone(MINI_SHOTS);
  asked.shots[0].camera[0].zoom = 1.6;
  asked.shots[0].direction.camera = 'A slower push in on the hand, easing to a stop.';
  asked.shots[1].labels[0].text = 'Touched by mistake';
  run.write('cuts/fix-1/shots.json', asked);
  stage.run(run);
  const out = run.json('cuts/fix-1/shots.json');
  assert.equal(out.shots[0].camera[0].zoom, 1.6);
  assert.deepEqual(out.shots[1], MINI_SHOTS.shots[1], 'the other shot is as it was');
  assert.deepEqual(await stage.gate(run), []);

  run.write('cuts/fix-1/shots.json', MINI_SHOTS);
  assert.match((await stage.gate(run)).join('\n'), /s01: unchanged, but the user asked "a slower push"/);

  const moved = structuredClone(MINI_SHOTS);
  moved.shots[0].lines = ['l1', 'l2'];
  moved.shots.pop();
  run.write('cuts/fix-1/shots.json', moved);
  stage.run(run);
  assert.ok((await stage.gate(run)).length > 0, 'a shot that takes another shot\'s line is refused');
});

// The real thing: a finished cut, a fix, the pictures before and after.
let ready = false;
before(async () => { ready = await hyperframesReady(); });

// The command runs under the run's lock, on a fresh read of run.json, as factory.mjs does.
const fixing = (run, args) => withRun(run.dir, (r) => fix(r, args));
const go = (run) => next(run.dir, { log: () => {}, budget: 600, stagesFor: (r) => stagesFor(r).filter((s) => /^(assets|build|render):(final|fix-\d+)$|^fix:\d+$/.test(s.id)) });

/** Mean SSIM of the frames outside [start, end) and of the frames inside it, at 30 fps. */
async function ssim(a, b, start, end) {
  const log = join(mkdtempSync(join(tmpdir(), 'factory-ssim-')), 'ssim.log');
  await exec('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', a, '-i', b, '-lavfi', `ssim=stats_file=${log}`, '-f', 'null', '-']);
  const rows = readFileSync(log, 'utf8').trim().split('\n').map((l) => Number(/All:([\d.]+)/.exec(l)[1]));
  const mean = (x) => x.reduce((p, c) => p + c, 0) / x.length;
  const inside = rows.filter((_, i) => i / 30 >= start && i / 30 < end);
  const outside = rows.filter((_, i) => !(i / 30 >= start && i / 30 < end));
  return { inside: mean(inside), outside: mean(outside), outsideMin: Math.min(...outside) };
}

test('two real fixes in a row change only their shot, keep each old video, and both stay in the final', async (t) => {
  if (!ready) return t.skip('hyperframes is not available offline here');
  const run = await miniRun({ withArt: false });
  mkdirSync(run.path('frames'), { recursive: true });
  await picture(run.path(MINI_STYLE.ref));
  run.write('cuts/final/shots.json', MINI_SHOTS);
  let out = await go(run);
  assert.equal(out.status, 'done', JSON.stringify(out));
  const original = readFileSync(run.path('out/final.mp4'));
  const [s1, s2] = run.json('cuts/final/build.json').shots;

  const one = await fixing(run, ['0:02', 'push in harder']);
  assert.equal(one.shot, 's01');
  assert.equal(((out = await go(run)), out.status), 'tasks', 'the host agent is asked for the shot');
  assert.equal(out.stage, 'fix:1');
  const next1 = structuredClone(run.json('cuts/final/shots.json'));
  next1.shots[0].camera[0].zoom = 1.7;
  next1.shots[0].direction.camera = 'A hard push in on the hand, held to the end.';
  next1.shots[1].marks[0].items[0].text = 'touched';
  run.write('cuts/fix-1/shots.json', next1);
  out = await go(run);
  assert.equal(out.status, 'done', JSON.stringify(out));
  assert.deepEqual(readFileSync(run.path('out/final.1.mp4')), original, 'the old video is kept as it was');
  assert.ok(!readFileSync(run.path('out/final.mp4')).equals(original));
  assert.deepEqual(run.json('cuts/fix-1/shots.json').shots[1], run.json('cuts/final/shots.json').shots[1]);
  const a = await ssim(run.path('out/final.1.mp4'), run.path('out/final.mp4'), s1.start, s1.end);
  assert.ok(a.inside < 0.97, `the fixed shot changed (inside ${a.inside})`);
  assert.ok(a.outside > 0.98, `the other shot did not (outside ${a.outside})`);

  const after1 = readFileSync(run.path('out/final.mp4'));
  const two = await fixing(run, [String(s2.start), 'hold the chart longer']);
  assert.equal(two.shot, 's02', 'a cut goes to the shot that starts there');
  assert.equal((await go(run)).status, 'tasks');
  const next2 = structuredClone(run.json('cuts/fix-1/shots.json'));
  next2.shots[1].camera[0].zoom = 1.5;
  next2.shots[1].direction.camera = 'A long push in that holds on the chart.';
  run.write('cuts/fix-2/shots.json', next2);
  out = await go(run);
  assert.equal(out.status, 'done', JSON.stringify(out));
  assert.deepEqual(readFileSync(run.path('out/final.2.mp4')), after1);
  const both = run.json('cuts/fix-2/shots.json').shots;
  assert.equal(both[0].camera[0].zoom, 1.7, 'fix one is still in the final video');
  assert.equal(both[1].camera[0].zoom, 1.5);
  const b = await ssim(run.path('out/final.2.mp4'), run.path('out/final.mp4'), s2.start, s2.end + 5);
  assert.ok(b.outside > 0.999, `fix one's shot is untouched by fix two (${b.outside})`);

  const late = await fixing(run, ['0:59', 'x']);
  assert.match(late.error, /past the end/);
  assert.ok(!existsSync(run.path('out/final.3.mp4')));
});
