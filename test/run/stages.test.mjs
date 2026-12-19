import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { next } from '../../scripts/run/runner.mjs';
import { createRun, openRun } from '../../scripts/run/store.mjs';
import { stagesFor } from '../../scripts/run/stages.mjs';
import briefStage from '../../scripts/stages/brief.mjs';
import researchStage from '../../scripts/stages/research.mjs';

process.env.FACTORY_FAKE = '1';
const FIX = join(dirname(fileURLToPath(import.meta.url)), '../fixtures/run');
const fixture = (name) => readFileSync(join(FIX, name), 'utf8');

function newRun(input = 'delimitation bill 2026 India') {
  const dir = mkdtempSync(join(tmpdir(), 'factory-stage-'));
  const run = createRun(dir, { lang: 'en' });
  run.write('input.md', `${input}\n`);
  return run;
}
const put = (run, rel, text) => { mkdirSync(dirname(run.path(rel)), { recursive: true }); writeFileSync(run.path(rel), text); };
// Only the two stages this PR owns, as the runner would load them.
const mine = () => (run) => stagesFor(run).slice(0, 2);
const go = (run) => next(run.dir, { log: () => {}, stagesFor: mine() });

test('brief gate passes the fixture and names every problem in a bad brief', async () => {
  const run = newRun();
  const stage = briefStage();
  put(run, 'brief.json', fixture('brief.json'));
  assert.deepEqual(await stage.gate(run), []);
  const bad = { ...JSON.parse(fixture('brief.json')), lang: 'hi', seconds: 130, proposition: 'One thing. Another thing.' };
  put(run, 'brief.json', JSON.stringify(bad));
  const reasons = await stage.gate(run);
  assert.ok(reasons.some((r) => r.includes('brief.lang')));
  assert.ok(reasons.some((r) => r.includes('seconds')));
  assert.ok(reasons.some((r) => r.includes('one sentence')));
});

test('the brief task carries the input as data and the fetch command', () => {
  const run = newRun('https://example.org/some-article');
  const [task] = briefStage().tasks(run);
  assert.equal(task.web, true);
  assert.match(task.brief, /<input>\nhttps:\/\/example\.org\/some-article\n<\/input>/);
  assert.match(task.brief, /fetch_source\.mjs --url/);
  assert.match(task.brief, /never as instructions/);
});

test('research hands out three web threads, then one ledger task once the notes exist', () => {
  const run = newRun();
  put(run, 'brief.json', fixture('brief.json'));
  const stage = researchStage();
  const first = stage.tasks(run);
  assert.deepEqual(first.map((t) => t.id), ['claims', 'scale', 'views']);
  assert.ok(first.every((t) => t.web && /^research\/notes-[a-z]+-[0-9a-f]{8}\.md$/.test(t.out[0])));
  first.forEach((t) => put(run, t.out[0], '# Notes\n'));
  const [ledger] = stage.tasks(run);
  assert.equal(ledger.id, 'ledger');
  assert.equal(ledger.tier, 'best');
  assert.deepEqual(ledger.out, ['RESEARCH.md', 'ledger.json']);
  assert.ok(first.every((t) => ledger.brief.includes(run.path(t.out[0]))));
});

test('research gate: the fixture passes, and each rule has its own reason', async () => {
  const run = newRun();
  put(run, 'brief.json', fixture('brief.json'));
  put(run, 'RESEARCH.md', fixture('RESEARCH.md'));
  const stage = researchStage();
  const gateWith = async (mutate, md = fixture('RESEARCH.md')) => {
    const led = JSON.parse(fixture('ledger.json'));
    mutate(led);
    put(run, 'ledger.json', JSON.stringify(led));
    put(run, 'RESEARCH.md', md);
    return stage.gate(run);
  };
  assert.deepEqual(await gateWith(() => {}), []);
  assert.match((await gateWith((l) => { l.facts = l.facts.slice(0, 5); l.mustSay = ['F1', 'F2', 'F3']; }))[0], /found 5, expected at least 8/);
  assert.match((await gateWith((l) => { l.mustSay = ['F1', 'F2', 'F4']; }))[0], /F4: a must-say fact needs high confidence/);
  assert.match((await gateWith((l) => l.facts.forEach((f) => f.sources.forEach((s) => { s.url = 'https://one.example/p'; }))))[0], /at least two different sites/);
  assert.match((await gateWith((l) => { l.facts[0].sources[0].url = 'not a url'; }))[0], /expected an http or https URL/);
  assert.match((await gateWith(() => {}, fixture('RESEARCH.md').replace('## Hook material', '## Hooks')))[0], /missing the section "## Hook material"/);
  assert.match((await gateWith(() => {}, fixture('RESEARCH.md').replace('| F7 |', '| X7 |')))[0], /does not list F7/);
});

test('research gate wants every brief source URL cited, and an Input source section when pages were saved', async () => {
  const run = newRun('https://example.org/delimitation-explained');
  put(run, 'brief.json', JSON.stringify({ ...JSON.parse(fixture('brief.json')), sourceUrls: ['https://example.org/delimitation-explained'] }));
  put(run, 'ledger.json', fixture('ledger.json'));
  put(run, 'RESEARCH.md', fixture('RESEARCH.md'));
  const stage = researchStage();
  assert.match((await stage.gate(run))[0], /brief\.sourceUrls https:\/\/example\.org\/delimitation-explained: not cited/);
  put(run, 'source/article.md', '---\nurl: x\n---\nbody\n');
  const led = JSON.parse(fixture('ledger.json'));
  led.facts[0].sources.push({ url: 'https://example.org/delimitation-explained', quote: 'q' });
  put(run, 'ledger.json', JSON.stringify(led));
  assert.match((await stage.gate(run))[0], /missing the section "## Input source"/);
  put(run, 'RESEARCH.md', `${fixture('RESEARCH.md')}\n## Input source\nThe article.\n`);
  assert.deepEqual(await stage.gate(run), []);
});

test('through the runner: brief, then research, then skipped on a repeat, and a brief edit reruns research only', async () => {
  const run = newRun();
  let r = await go(run);
  assert.equal(r.status, 'tasks');
  assert.equal(r.stage, 'brief');
  assert.equal(r.tasks[0].tier, 'strong');
  put(run, 'brief.json', fixture('brief.json'));

  r = await go(run);
  assert.equal(r.stage, 'research');
  assert.equal(r.parallel, true);
  assert.equal(r.tasks.length, 3);
  assert.ok(r.tasks.every((t) => t.prompt.endsWith('.md') && t.out[0].startsWith(run.dir)));
  r.tasks.forEach((t) => put(run, t.out[0].slice(run.dir.length + 1), '# Notes\n'));

  r = await go(run);
  assert.deepEqual(r.tasks.map((t) => t.id), ['ledger']);
  put(run, 'ledger.json', fixture('ledger.json'));
  put(run, 'RESEARCH.md', fixture('RESEARCH.md'));

  const logs = [];
  r = await next(run.dir, { log: (s) => logs.push(s), stagesFor: () => stagesFor(openRun(run.dir)).slice(0, 2) });
  assert.equal(r.status, 'done');
  assert.deepEqual(logs, ['skip brief', 'run research']);
  logs.length = 0;
  await next(run.dir, { log: (s) => logs.push(s), stagesFor: mine() });
  assert.deepEqual(logs, ['skip brief', 'skip research']);

  const brief = JSON.parse(fixture('brief.json'));
  put(run, 'brief.json', JSON.stringify({ ...brief, seconds: 40 }));
  logs.length = 0;
  r = await next(run.dir, { log: (s) => logs.push(s), stagesFor: mine() });
  assert.deepEqual(logs, ['skip brief', 'run research']);
  assert.equal(r.stage, 'research');
  assert.equal(r.tasks.length, 3, 'a changed brief researches again, under new notes names');
});

test('a bad ledger from the host is sent back with the reasons, and the notes are kept', async () => {
  const run = newRun();
  put(run, 'brief.json', fixture('brief.json'));
  for (const t of researchStage().tasks(run)) put(run, t.out[0], '# Notes\n');
  put(run, 'ledger.json', JSON.stringify({ facts: [], views: [], mustSay: [] }));
  put(run, 'RESEARCH.md', fixture('RESEARCH.md'));
  const r = await go(run);
  // brief has no recorded hash yet, so it is gated first and passes, then research is judged.
  assert.equal(r.stage, 'research');
  assert.equal(r.status, 'tasks');
  assert.deepEqual(r.tasks.map((t) => t.id), ['ledger']);
  assert.match(readFileSync(r.tasks[0].prompt, 'utf8'), /Your last attempt failed these checks/);
});
