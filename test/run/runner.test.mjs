import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { next } from '../../scripts/run/runner.mjs';
import { createRun, openRun } from '../../scripts/run/store.mjs';
import { NotBuilt } from '../../scripts/run/stages.mjs';

const newRun = () => { const dir = mkdtempSync(join(tmpdir(), 'factory-run-')); createRun(dir, { lang: 'en' }); return dir; };
const read = (dir, rel) => readFileSync(join(dir, rel), 'utf8');
const state = (dir) => openRun(dir).state;

// A script stage that copies its inputs' text into one output and counts how often it ran.
function copier(id, inputs, output, calls, extra = {}) {
  return {
    id,
    load: async () => ({
      id, kind: 'script', version: 1, inputs: () => inputs, outputs: () => [output],
      run: (run) => { calls.push(id); run.write(output, inputs.map((i) => run.read(i)).join('+') + `|${id}`); },
      ...extra,
    }),
  };
}
// An agent stage whose tasks write nothing themselves: the test plays the host.
const agent = (id, tasks, extra = {}) => ({
  id,
  load: async () => ({
    id, kind: 'agent', version: 1, inputs: () => extra.inputs ?? [], outputs: () => tasks.flatMap((t) => t.out),
    tasks: () => tasks.map((t) => ({ brief: `Do ${t.id}.`, ...t })), gate: extra.gate,
  }),
});
const go = (dir, stages, opts = {}) => next(dir, { log: () => {}, stagesFor: () => stages, ...opts });

test('a fresh run does every stage in order and reports done', async () => {
  const dir = newRun();
  writeFileSync(join(dir, 'in.txt'), 'seed');
  const calls = [];
  const stages = [copier('a', ['in.txt'], 'a.txt', calls), copier('b', ['a.txt'], 'b.txt', calls)];
  const r = await go(dir, stages);
  assert.equal(r.status, 'done');
  assert.deepEqual(calls, ['a', 'b']);
  assert.equal(read(dir, 'b.txt'), 'seed|a|b');
  assert.equal(existsSync(join(dir, '.lock')), false);
});

test('a repeat run skips every done stage', async () => {
  const dir = newRun();
  writeFileSync(join(dir, 'in.txt'), 'seed');
  const calls = [];
  const logs = [];
  const stages = [copier('a', ['in.txt'], 'a.txt', calls), copier('b', ['a.txt'], 'b.txt', calls)];
  await go(dir, stages);
  const r = await go(dir, stages, { log: (s) => logs.push(s) });
  assert.equal(r.status, 'done');
  assert.deepEqual(calls, ['a', 'b']);
  assert.deepEqual(logs, ['skip a', 'skip b']);
});

test('a crash between the temporary write and the rename leaves no half file and the rerun finishes', async () => {
  const dir = newRun();
  let crash = true;
  const stage = {
    id: 'a',
    load: async () => ({
      id: 'a', kind: 'script', version: 1, inputs: () => [], outputs: () => ['a.txt'],
      run: (run) => {
        if (crash) { writeFileSync(run.path('a.txt.tmp'), 'half'); throw new Error('killed'); }
        run.write('a.txt', 'whole');
      },
    }),
  };
  const first = await go(dir, [stage]);
  assert.equal(first.status, 'failed');
  assert.equal(existsSync(join(dir, 'a.txt')), false);
  crash = false;
  assert.equal((await go(dir, [stage])).status, 'done');
  assert.equal(read(dir, 'a.txt'), 'whole');
  assert.equal(existsSync(join(dir, 'a.txt.tmp')), false);
});

test('a changed input reruns only that stage and the later stages that read it', async () => {
  const dir = newRun();
  writeFileSync(join(dir, 'x.txt'), 'x1');
  writeFileSync(join(dir, 'y.txt'), 'y1');
  const calls = [];
  const stages = [
    copier('a', ['x.txt'], 'a.txt', calls), copier('b', ['a.txt'], 'b.txt', calls), copier('c', ['y.txt'], 'c.txt', calls),
  ];
  await go(dir, stages);
  calls.length = 0;
  writeFileSync(join(dir, 'x.txt'), 'x2');
  await go(dir, stages);
  assert.deepEqual(calls, ['a', 'b']);
  assert.equal(read(dir, 'b.txt'), 'x2|a|b');
  const stale = readdirSync(join(dir, '.stale')).flatMap((d) => readdirSync(join(dir, '.stale', d)));
  assert.deepEqual(stale.sort(), ['a.txt', 'b.txt']);
});

test('a hand-edited output stays, its stage does not rerun, and later stages pick the edit up', async () => {
  const dir = newRun();
  writeFileSync(join(dir, 'in.txt'), 'seed');
  const calls = [];
  const stages = [copier('a', ['in.txt'], 'a.txt', calls), copier('b', ['a.txt'], 'b.txt', calls)];
  await go(dir, stages);
  calls.length = 0;
  writeFileSync(join(dir, 'a.txt'), 'by hand');
  await go(dir, stages);
  assert.deepEqual(calls, ['b']);
  assert.equal(read(dir, 'a.txt'), 'by hand');
  assert.equal(read(dir, 'b.txt'), 'by hand|b');
});

test('a deleted output reruns its stage', async () => {
  const dir = newRun();
  const calls = [];
  const stages = [copier('a', [], 'a.txt', calls)];
  await go(dir, stages);
  (await import('node:fs')).unlinkSync(join(dir, 'a.txt'));
  await go(dir, stages);
  assert.deepEqual(calls, ['a', 'a']);
});

test('an agent stage hands out tasks, then gates what the host wrote', async () => {
  const dir = newRun();
  const stage = agent('think', [{ id: 't1', out: ['t1.txt'], tier: 'best', web: true }, { id: 't2', out: ['t2.txt'] }]);
  const r = await go(dir, [stage]);
  assert.equal(r.status, 'tasks');
  assert.equal(r.stage, 'think');
  assert.equal(r.parallel, true);
  assert.deepEqual(r.tasks.map((t) => [t.id, t.tier, t.web]), [['t1', 'best', true], ['t2', 'strong', false]]);
  assert.equal(r.tasks[0].out[0], join(dir, 't1.txt'));
  const prompt = readFileSync(r.tasks[0].prompt, 'utf8');
  assert.match(prompt, /Do t1\./);
  assert.match(prompt, new RegExp(`${join(dir, 't1.txt')}`));
  writeFileSync(join(dir, 't1.txt'), 'one');
  writeFileSync(join(dir, 't2.txt'), 'two');
  assert.equal((await go(dir, [stage])).status, 'done');
});

test('partial agent outputs reissue only the missing tasks', async () => {
  const dir = newRun();
  const stage = agent('think', [{ id: 't1', out: ['t1.txt'] }, { id: 't2', out: ['t2.txt'] }, { id: 't3', out: ['t3.txt'] }]);
  await go(dir, [stage]);
  writeFileSync(join(dir, 't2.txt'), 'two');
  const r = await go(dir, [stage]);
  assert.deepEqual(r.tasks.map((t) => t.id), ['t1', 't3']);
  assert.equal(r.parallel, true);
  writeFileSync(join(dir, 't1.txt'), 'one');
  const last = await go(dir, [stage]);
  assert.deepEqual(last.tasks.map((t) => t.id), ['t3']);
  assert.equal(last.parallel, false);
});

test('a failing gate reissues the tasks with the reasons, and fails for good after three attempts', async () => {
  const dir = newRun();
  const stage = agent('think', [{ id: 't1', out: ['t1.txt'] }], { gate: (run) => (run.read('t1.txt').includes('good') ? [] : ['t1: not good enough']) });
  let r = await go(dir, [stage]);
  assert.equal(r.status, 'tasks');
  for (let attempt = 1; attempt <= 2; attempt++) {
    writeFileSync(join(dir, 't1.txt'), 'bad');
    r = await go(dir, [stage]);
    assert.equal(r.status, 'tasks', `attempt ${attempt} is reissued`);
    const prompt = readFileSync(r.tasks[0].prompt, 'utf8');
    assert.match(prompt, /failed these checks/);
    assert.match(prompt, /t1: not good enough/);
    assert.equal(existsSync(join(dir, 't1.txt')), false, 'the bad output is moved aside');
  }
  writeFileSync(join(dir, 't1.txt'), 'bad');
  r = await go(dir, [stage]);
  assert.equal(r.status, 'failed');
  assert.equal(r.stage, 'think');
  assert.deepEqual(r.errors, ['t1: not good enough']);
  assert.match(r.help, /--retry/);
  assert.equal(read(dir, 't1.txt'), 'bad', 'the final bad output stays for the user to edit');

  r = await go(dir, [stage]);
  assert.equal(r.status, 'failed', 'a plain rerun does not start another round');
  r = await go(dir, [stage], { retry: true });
  assert.equal(r.status, 'tasks', '--retry reissues');
  writeFileSync(join(dir, 't1.txt'), 'a good one');
  assert.equal((await go(dir, [stage])).status, 'done');
});

test('hand-fixing a failed agent output passes the gate on the next call', async () => {
  const dir = newRun();
  const stage = agent('think', [{ id: 't1', out: ['t1.txt'] }], { gate: (run) => (run.read('t1.txt') === 'ok' ? [] : ['nope']) });
  await go(dir, [stage]);
  for (let i = 0; i < 3; i++) { writeFileSync(join(dir, 't1.txt'), 'bad'); await go(dir, [stage]); }
  writeFileSync(join(dir, 't1.txt'), 'ok');
  assert.equal((await go(dir, [stage])).status, 'done');
});

test('a failing gate on a script stage fails at once with the reasons', async () => {
  const dir = newRun();
  const stage = copier('a', [], 'a.txt', [], { gate: () => ['a.txt: wrong'] });
  const r = await go(dir, [stage]);
  assert.deepEqual([r.status, r.stage, r.errors], ['failed', 'a', ['a.txt: wrong']]);
});

test('a stage module that is not built ends the run with failed and help', async () => {
  const dir = newRun();
  const calls = [];
  const missing = { id: 'cliches', load: async () => { throw new NotBuilt('stage module cliches is not built yet'); } };
  const r = await go(dir, [copier('a', [], 'a.txt', calls), missing]);
  assert.deepEqual([r.status, r.stage, r.help], ['failed', 'cliches', 'stage cliches is not built yet']);
  assert.deepEqual(calls, ['a']);
});

test('two next calls at once: the second is told to wait and nothing runs twice', async () => {
  const dir = newRun();
  let release;
  const gate = new Promise((r) => { release = r; });
  const calls = [];
  const slow = {
    id: 'slow',
    load: async () => ({ id: 'slow', kind: 'script', version: 1, inputs: () => [], outputs: () => ['s.txt'], run: async (run) => { calls.push('slow'); await gate; run.write('s.txt', 'x'); } }),
  };
  const first = go(dir, [slow]);
  await new Promise((r) => setTimeout(r, 30));
  const second = await go(dir, [slow]);
  assert.equal(second.status, 'failed');
  assert.match(second.errors[0], /another factory command is running/);
  release();
  assert.equal((await first).status, 'done');
  assert.deepEqual(calls, ['slow']);
});

test('two real processes at once: exactly one takes the lock', async () => {
  const dir = newRun();
  const code = `
    import { withRun } from ${JSON.stringify(new URL('../../scripts/run/store.mjs', import.meta.url).href)};
    try { await withRun(${JSON.stringify(dir)}, () => new Promise((r) => setTimeout(r, 400))); console.log('ran'); }
    catch (e) { console.log('busy'); }`;
  const { spawn } = await import('node:child_process');
  const out = await Promise.all([1, 2].map(() => new Promise((res) => {
    const p = spawn(process.execPath, ['--input-type=module', '-e', code]);
    let s = ''; p.stdout.on('data', (d) => { s += d; }); p.on('close', () => res(s.trim()));
  })));
  assert.deepEqual(out.sort(), ['busy', 'ran']);
});

test('a lock whose pid is dead is replaced', async () => {
  const dir = newRun();
  const dead = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))']);
  writeFileSync(join(dir, '.lock'), dead.stdout.toString());
  const r = await go(dir, [copier('a', [], 'a.txt', [])]);
  assert.equal(r.status, 'done');
  assert.equal(existsSync(join(dir, '.lock')), false);
});

test('a lock held by a live pid is respected', async () => {
  const dir = newRun();
  writeFileSync(join(dir, '.lock'), String(process.ppid));
  const r = await go(dir, [copier('a', [], 'a.txt', [])]);
  assert.equal(r.status, 'failed');
  assert.match(r.help, /call next again/);
});

test('the budget returns again between units, and each call makes progress', async () => {
  const dir = newRun();
  const calls = [];
  const stages = [copier('a', [], 'a.txt', calls), copier('b', [], 'b.txt', calls), copier('c', [], 'c.txt', calls)];
  let r = await go(dir, stages, { budget: 0 });
  assert.deepEqual([r.status, r.stage], ['again', 'b']);
  assert.match(r.progress, /1 stage/);
  r = await go(dir, stages, { budget: 0 });
  assert.deepEqual([r.status, r.stage], ['again', 'c']);
  r = await go(dir, stages, { budget: 0 });
  assert.equal(r.status, 'done');
  assert.deepEqual(calls, ['a', 'b', 'c']);
});

test('a script stage that returns more yields again with its progress, and resumes', async () => {
  const dir = newRun();
  let n = 0;
  const stage = {
    id: 'many',
    load: async () => ({
      id: 'many', kind: 'script', version: 1, inputs: () => [], outputs: () => ['m.txt'],
      run: (run, ctl) => { assert.equal(typeof ctl.deadline, 'number'); if (++n < 3) return { more: `${n}/3 done` }; run.write('m.txt', 'x'); },
    }),
  };
  assert.deepEqual(await go(dir, [stage]), { status: 'again', stage: 'many', progress: '1/3 done' });
  assert.equal((await go(dir, [stage])).progress, '2/3 done');
  assert.equal((await go(dir, [stage])).status, 'done');
});

test('a checkpoint stops the run until the answer exists, then the run goes on', async () => {
  const dir = newRun();
  const calls = [];
  const pick = {
    id: 'pick',
    load: async () => ({
      id: 'pick', kind: 'checkpoint', version: 1, inputs: () => [], outputs: () => ['pick.json'],
      ask: (run) => (run.exists('pick.json') ? null : { message: 'Which one?', show: ['frames/peaks.jpg'] }),
    }),
  };
  const stages = [copier('a', [], 'a.txt', calls), pick, copier('b', ['pick.json'], 'b.txt', calls)];
  let r = await go(dir, stages);
  assert.deepEqual(r, { status: 'checkpoint', stage: 'pick', message: 'Which one?', show: [join(dir, 'frames/peaks.jpg')] });
  writeFileSync(join(dir, 'pick.json'), '{"conceptId":"C01"}');
  r = await go(dir, stages);
  assert.equal(r.status, 'done');
  assert.deepEqual(calls, ['a', 'b']);
});

test('a stage that finishes without its outputs fails and names them', async () => {
  const dir = newRun();
  const stage = { id: 'a', load: async () => ({ id: 'a', kind: 'script', version: 1, inputs: () => [], outputs: () => ['a.txt'], run: () => {} }) };
  const r = await go(dir, [stage]);
  assert.deepEqual(r.errors, ['missing output a.txt']);
});

test('a stage that throws fails with the message and does not poison the run', async () => {
  const dir = newRun();
  let boom = true;
  const stage = { id: 'a', load: async () => ({ id: 'a', kind: 'script', version: 1, inputs: () => [], outputs: () => ['a.txt'], run: (run) => { if (boom) throw new Error('disk on fire'); run.write('a.txt', 'x'); } }) };
  const r = await go(dir, [stage]);
  assert.deepEqual([r.status, r.errors], ['failed', ['disk on fire']]);
  boom = false;
  assert.equal((await go(dir, [stage])).status, 'done');
});

test('a stage that rewrites a file a later stage also claims makes the later stage rerun', async () => {
  const dir = newRun();
  writeFileSync(join(dir, 'x.txt'), '1');
  const calls = [];
  const shared = (id, input) => copier(id, [input], 'out/final.mp4', calls);
  const stages = [shared('render:final', 'x.txt'), shared('render:fix-1', 'x.txt')];
  await go(dir, stages);
  assert.deepEqual(calls, ['render:final', 'render:fix-1']);
  calls.length = 0;
  assert.equal((await go(dir, stages)).status, 'done');
  assert.deepEqual(calls, [], 'a repeat run leaves both alone');
  writeFileSync(join(dir, 'x.txt'), '2');
  await go(dir, stages);
  assert.deepEqual(calls, ['render:final', 'render:fix-1']);
  assert.match(read(dir, 'out/final.mp4'), /render:fix-1$/);
});

test('done lists the files in out/', async () => {
  const dir = newRun();
  const r = await go(dir, [copier('a', [], 'out/final.mp4', [])]);
  assert.deepEqual(r, { status: 'done', outputs: [join(dir, 'out/final.mp4')] });
});

test('run.json keeps stage records with timings', async () => {
  const dir = newRun();
  await go(dir, [copier('a', [], 'a.txt', [])]);
  const rec = state(dir).stages.a;
  assert.equal(rec.done, true);
  assert.equal(typeof rec.ms, 'number');
  assert.ok(rec.startedAt && rec.doneAt);
});

test('issuing a task creates the folders of its outputs, for a host that writes with a shell redirect', async () => {
  const dir = newRun();
  const r = await go(dir, [agent('a', [{ id: 't', out: ['deep/er/t.txt'] }])]);
  assert.equal(r.status, 'tasks');
  assert.equal(existsSync(join(dir, 'deep/er')), true);
});
