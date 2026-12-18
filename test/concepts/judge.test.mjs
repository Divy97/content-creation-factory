import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync, existsSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { detectHost, judgePlans } from '../../scripts/judge/host.mjs';
import { fakeJudge } from '../../scripts/judge/fake.mjs';
import { finish } from '../../scripts/judge/result.mjs';
import judgeStage, { splitByFactGate } from '../../scripts/stages/judge.mjs';
import { pick, validIds } from '../../scripts/run/pick.mjs';
import pickStage from '../../scripts/stages/pick.mjs';
import { cards, ctl, runWith } from './stubrun.mjs';

const JUDGE = { vendor: 'openai', model: 'm', crossVendor: true };

/** A run that has reached the judge: 20 cards in pool.json. */
function poolRun() {
  const run = runWith();
  const pooled = ['g1', 'g2', 'g3', 'g4'].flatMap((s) => cards(s)).map(({ probability, ...c }, i) => ({ id: `C${String(i + 1).padStart(2, '0')}`, ...c }));
  run.write('pool.json', pooled);
  return { run, pooled };
}

const allPairs = (ids, winner) =>
  ids.flatMap((a, i) => ids.slice(i + 1).map((b) => ({ a, b, first: winner(a, b, 1), second: winner(a, b, 2), why: 'because' })));

test('a win needs both orders to agree, and the program counts', () => {
  const { pooled } = poolRun();
  const ids = ['C01', 'C02', 'C03', 'C04'];
  const raw = {
    clusters: [], kills: [], finalists: ids,
    tournament: allPairs(ids, (a, b, order) => (a === 'C01' && b === 'C02' ? (order === 1 ? a : b) : a)),
    ranking: [{ id: 'C04', why: 'model says' }], verdict: 'competent', missing: 'x',
  };
  const r = finish({ raw, cards: pooled, codeKills: [], judge: JUDGE });
  assert.ok(r.ok);
  assert.deepEqual(r.json.ranking.map((x) => x.id), ['C01', 'C02', 'C03', 'C04']);
  const tie = r.tournament.find((t) => t.a === 'C01' && t.b === 'C02');
  assert.equal(tie.result, 'tie');
  assert.deepEqual(r.scores.find((s) => s.id === 'C01'), { id: 'C01', wins: 2, ties: 1, losses: 0 });
});

test('too few distinct finalists is an error, so the judge is asked again', () => {
  const { pooled } = poolRun();
  const ids = ['C01', 'C02', 'C03', 'C04', 'C05'];
  const raw = {
    clusters: [{ keep: 'C01', duplicates: ['C02', 'C03'], core: 'same' }],
    kills: [{ id: 'C05', gate: 'clear', why: 'muddled' }],
    finalists: ids, // lists two duplicates and a killed card
    tournament: allPairs(ids, (a) => a),
    ranking: [], verdict: 'competent', missing: '',
  };
  const r = finish({ raw, cards: pooled, codeKills: [], judge: JUDGE });
  assert.equal(r.ok, false);
  assert.match(r.error, /only 2 valid finalists/);
});

test('a ranking with enough distinct ideas passes and never repeats a cluster', () => {
  const { pooled } = poolRun();
  const ids = ['C01', 'C02', 'C03', 'C04', 'C05', 'C06'];
  const raw = {
    clusters: [{ keep: 'C01', duplicates: ['C02'], core: 'same' }],
    kills: [{ id: 'C06', gate: 'clear', why: 'muddled' }],
    finalists: ids, tournament: allPairs(ids, (a) => a), ranking: [], verdict: 'competent', missing: '',
  };
  const r = finish({ raw, cards: pooled, codeKills: [], judge: JUDGE });
  assert.ok(r.ok);
  assert.deepEqual(r.json.ranking.map((x) => x.id), ['C01', 'C03', 'C04', 'C05']);
  assert.deepEqual(r.json.kills.map((k) => k.id), ['C06']);
});

test('the fact gate kills a card with a number that is not in its cited facts', () => {
  const { run, pooled } = poolRun();
  pooled[3] = { ...pooled[3], peak: 'The seal held for 55 years' };
  const { kept, codeKills } = splitByFactGate(pooled, run.json('ledger.json'));
  assert.equal(kept.length, 19);
  assert.equal(codeKills[0].id, 'C04');
  assert.equal(codeKills[0].gate, 'true');
  assert.match(codeKills[0].why, /"55" in peak/);
});

test('FACTORY_FAKE gives a canned judge result through the real code path', async () => {
  process.env.FACTORY_FAKE = '1';
  try {
    const { run, pooled } = poolRun();
    pooled[0] = { ...pooled[0], hook: 'It lasts 55 years' };
    run.write('pool.json', pooled);
    await judgeStage().run(run, ctl);
    const j = run.json('judge.json');
    assert.deepEqual(j.judge, { vendor: 'openai', model: 'fake', crossVendor: true });
    assert.ok(j.ranking.length >= 3);
    assert.ok(!j.ranking.some((r) => r.id === 'C01'), 'the fact-gate kill is not ranked');
    assert.ok(j.kills.some((k) => k.id === 'C01' && k.gate === 'true'));
    assert.deepEqual(judgeStage().gate(run), []);
    assert.ok(!run.read('judge.md').startsWith('judge: same vendor'));
    assert.match(run.read('judge.md'), /## Top three/);
  } finally {
    delete process.env.FACTORY_FAKE;
  }
});

test('host detection reads the real variables and honours FACTORY_HOST', () => {
  assert.equal(detectHost({ CLAUDECODE: '1' }), 'claude');
  assert.equal(detectHost({ CODEX_THREAD_ID: 'x', CODEX_CI: '1' }), 'codex');
  assert.equal(detectHost({ CODEX_THREAD_ID: 'x', CLAUDECODE: '1' }), 'claude');
  assert.equal(detectHost({ CODEX_THREAD_ID: 'x', CLAUDECODE: '1', FACTORY_HOST: 'codex' }), 'codex');
  assert.equal(detectHost({}), 'claude');
});

test('the judge plan is the other vendor twice, then the host', () => {
  const has = () => true;
  const codexModel = () => 'gpt-first';
  const claude = judgePlans({ env: { CLAUDECODE: '1' }, has, codexModel });
  assert.deepEqual(claude.map((p) => [p.cli, p.model, p.crossVendor]), [['codex', 'gpt-first', true], ['codex', 'gpt-first', true], ['claude', 'opus', false]]);
  const codex = judgePlans({ env: { FACTORY_HOST: 'codex' }, has, codexModel });
  assert.deepEqual(codex.map((p) => [p.cli, p.crossVendor]), [['claude', true], ['claude', true], ['codex', false]]);
  const alone = judgePlans({ env: { CLAUDECODE: '1' }, has: (c) => c === 'claude', codexModel });
  assert.deepEqual(alone.map((p) => [p.cli, p.crossVendor]), [['claude', false], ['claude', false]]);
  assert.deepEqual(judgePlans({ env: { CLAUDECODE: '1' }, has, codexModel: () => null }).map((p) => p.cli), ['claude', 'claude']);
});

// Fake `codex` and `claude` programs, so the detached job path runs for real and offline.
function fakeClis(answer) {
  const dir = mkdtempSync(join(tmpdir(), 'f3-bin-'));
  const mode = join(dir, 'mode');
  const calls = join(dir, 'calls');
  writeFileSync(join(dir, 'answer.json'), JSON.stringify(answer));
  writeFileSync(mode, 'ok\nok\nok\nok\n');
  const common = `case "$1" in --version) echo 1.0; exit 0;; esac\nmode=$(head -n1 "${mode}"); tail -n +2 "${mode}" > "${mode}.t"; mv "${mode}.t" "${mode}"; echo "$0 $mode" >> "${calls}"\n`;
  const body = (emit) => `${common}if [ "$mode" = sleep ]; then sleep 20; exit 0; fi\nif [ "$mode" = garbage ]; then ${emit.garbage}; exit 0; fi\nif [ "$mode" = slow ]; then sleep 3; fi\nif [ "$mode" = fail ]; then exit 3; fi\n${emit.ok}\n`;
  writeFileSync(
    join(dir, 'codex'),
    `#!/bin/sh\nif [ "$1" = debug ]; then echo '{"models":[{"slug":"gpt-fake","visibility":"list"}]}'; exit 0; fi\n` +
      body({
        garbage: `while [ $# -gt 0 ]; do [ "$1" = -o ] && echo 'not json' > "$2"; shift; done`,
        ok: `while [ $# -gt 0 ]; do [ "$1" = -o ] && cp "${dir}/answer.json" "$2"; shift; done; cat >/dev/null`,
      }),
  );
  writeFileSync(
    join(dir, 'claude'),
    `#!/bin/sh\n` +
      body({ garbage: `echo '{"is_error":false,"result":"nope"}'`, ok: `cat >/dev/null; printf '{"is_error":false,"structured_output":%s}' "$(cat "${dir}/answer.json")"` }),
  );
  chmodSync(join(dir, 'codex'), 0o755);
  chmodSync(join(dir, 'claude'), 0o755);
  return { dir, queue: (...modes) => writeFileSync(mode, `${modes.join('\n')}\nok\nok\nok\n`), calls: () => (existsSync(calls) ? readFileSync(calls, 'utf8').trim().split('\n') : []) };
}

async function withEnv(env, fn) {
  const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  Object.assign(process.env, env);
  try {
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(saved)) (v === undefined ? delete process.env[k] : (process.env[k] = v));
  }
}

const answerFor = (pooled) => {
  const ids = pooled.map((c) => c.id).slice(0, 6);
  return { clusters: [], kills: [], finalists: ids, tournament: allPairs(ids, (a) => a), ranking: [], verdict: 'competent', missing: 'sharper hook' };
};

test('a cross-vendor judge runs as a detached job and writes judge.json', async () => {
  const { run, pooled } = poolRun();
  const cli = fakeClis(answerFor(pooled));
  await withEnv({ PATH: `${cli.dir}:${process.env.PATH}`, FACTORY_HOST: 'claude' }, async () => {
    await judgeStage().run(run, { deadline: Date.now() + 30_000, log() {} });
  });
  const j = run.json('judge.json');
  assert.deepEqual(j.judge, { vendor: 'openai', model: 'gpt-fake', crossVendor: true });
  assert.deepEqual(j.ranking.slice(0, 3).map((r) => r.id), ['C01', 'C02', 'C03']);
  assert.ok(!run.read('judge.md').startsWith('judge: same vendor'));
  assert.match(cli.calls().at(-1), /codex ok/);
});

test('a judge that outlives the budget is picked up by the next call, and runs once', async () => {
  const { run, pooled } = poolRun();
  const cli = fakeClis(answerFor(pooled));
  cli.queue('slow');
  await withEnv({ PATH: `${cli.dir}:${process.env.PATH}`, FACTORY_HOST: 'claude' }, async () => {
    const first = await judgeStage().run(run, { deadline: Date.now() + 800, log() {} });
    assert.match(first.more, /judge running on codex/);
    assert.ok(!run.exists('judge.json'));
    const second = await judgeStage().run(run, { deadline: Date.now() + 30_000, log() {} });
    assert.equal(second, undefined);
  });
  assert.ok(run.exists('judge.json'));
  assert.equal(cli.calls().filter((c) => /codex slow/.test(c)).length, 1, 'one process served both calls');
});

test('timeouts and bad answers retry, then the host CLI judges and says so', async () => {
  const { run, pooled } = poolRun();
  const cli = fakeClis(answerFor(pooled));
  cli.queue('sleep', 'garbage');
  await withEnv({ PATH: `${cli.dir}:${process.env.PATH}`, FACTORY_HOST: 'claude', FACTORY_JUDGE_TIMEOUT: '1' }, async () => {
    await judgeStage().run(run, { deadline: Date.now() + 60_000, log() {} });
  });
  const j = run.json('judge.json');
  assert.equal(j.judge.crossVendor, false);
  assert.equal(j.judge.vendor, 'anthropic');
  assert.deepEqual(cli.calls().map((c) => c.split(' ').at(-1)), ['sleep', 'garbage', 'ok'], 'two tries on the other vendor, then the host');
  assert.match(cli.calls()[2], /claude/);
  assert.ok(run.read('judge.md').startsWith('judge: same vendor\n'));
});

test('with no other vendor, the host CLI judges and judge.md starts with the same vendor line', async () => {
  const { run, pooled } = poolRun();
  const cli = fakeClis(answerFor(pooled));
  const only = mkdtempSync(join(tmpdir(), 'f3-only-'));
  for (const f of ['claude']) writeFileSync(join(only, f), readFileSync(join(cli.dir, f)), { mode: 0o755 });
  await withEnv({ PATH: `${only}:/usr/bin:/bin`, FACTORY_HOST: 'claude' }, async () => {
    await judgeStage().run(run, { deadline: Date.now() + 30_000, log() {} });
  });
  assert.equal(run.json('judge.json').judge.crossVendor, false);
  assert.ok(run.read('judge.md').split('\n')[0] === 'judge: same vendor');
});

test('a judge that always fails ends the stage with an error, and a retry starts fresh', async () => {
  const { run, pooled } = poolRun();
  const cli = fakeClis(answerFor(pooled));
  cli.queue('fail', 'fail', 'fail');
  await withEnv({ PATH: `${cli.dir}:${process.env.PATH}`, FACTORY_HOST: 'claude' }, async () => {
    await assert.rejects(judgeStage().run(run, { deadline: Date.now() + 30_000, log() {} }), /failed 3 times/);
    assert.ok(!run.exists('judge/job.json'));
  });
});

// The pick command and the checkpoint.
function pickedRun() {
  const { run, pooled } = poolRun();
  run.write('judge.json', {
    judge: JUDGE, ranking: ['C07', 'C03', 'C11', 'C01'].map((id) => ({ id, why: 'x' })), kills: [], verdict: 'competent', missing: 'sharper',
  });
  return { run, pooled };
}

test('pick records a valid id and the checkpoint is then answered', () => {
  const { run } = pickedRun();
  const stage = pickStage();
  const ask = stage.ask(run);
  assert.match(ask.message, /\/factory:pick C07/);
  assert.match(ask.message, /C03\. Card/);
  assert.deepEqual(ask.show.map((p) => p.split('/').pop()), []);
  const r = pick(run.dir, 'c03');
  assert.ok(r.ok);
  assert.deepEqual(run.json('pick.json'), { conceptId: 'C03' });
  assert.equal(stage.ask(run), null);
  assert.deepEqual(stage.gate(run), []);
});

test('a bad id lists the valid ids and changes nothing', () => {
  const { run } = pickedRun();
  for (const bad of ['C99', 'C01', '', undefined]) {
    const r = pick(run.dir, bad);
    assert.equal(r.ok, false);
    assert.match(r.message, /Valid ids: C07, C03, C11\./);
    assert.ok(!run.exists('pick.json'));
  }
  assert.deepEqual(validIds(run.dir), ['C07', 'C03', 'C11']);
  assert.match(pick(runWith().dir, 'C01').message, /nothing to pick/);
});

test('the pick checkpoint tells the user when the judge was the same vendor', () => {
  const { run } = pickedRun();
  run.write('judge.json', { ...run.json('judge.json'), judge: { ...JUDGE, crossVendor: false } });
  assert.match(pickStage().ask(run).message, /same vendor/);
});
