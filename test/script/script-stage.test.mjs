import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { next } from '../../scripts/run/runner.mjs';
import scriptStage from '../../scripts/stages/script.mjs';
import { clone, fixture, newRun } from './helpers.mjs';

const card = { id: 'C07', title: 'The Frozen Ledger', probability: 0.04, logline: 'A ledger that cannot be erased.', proposition: 'The freeze is a deal.',
  world: 'A cut-paper ledger', device: 'ledger', hook: 'a ledger page with 543 rows', peak: 'rows multiply', end: 'the page stops again', factIds: ['F1'], whyNotCliche: 'x' };
const go = (dir) => next(dir, { log: () => {}, stagesFor: () => [{ id: 'script', load: async () => scriptStage() }] });
const dirWithoutScript = () => newRun({ 'pick.json': { conceptId: 'C07' }, 'pool.json': [card], 'script.json': null });

test('with no script the stage hands the host one task that names the concept, the facts, and the output', async () => {
  const dir = dirWithoutScript();
  const r = await go(dir);
  assert.equal(r.status, 'tasks');
  assert.equal(r.tasks.length, 1);
  assert.equal(r.tasks[0].tier, 'best');
  const prompt = readFileSync(r.tasks[0].prompt, 'utf8');
  assert.match(prompt, /The Frozen Ledger/);
  assert.match(prompt, /F1 \(high, MUST SAY\): The Lok Sabha has 543 elected seats/);
  assert.match(prompt, /F5 \(medium, MUST SAY\)/);
  assert.match(prompt, /8 to 16 lines/);
  assert.match(prompt, /about \d+ to \d+ words/);
  assert.ok(r.tasks[0].out[0].endsWith('script.json'));
  assert.doesNotMatch(prompt, /\u2014/);
});

test('a good script passes the gate and the stage is done', async () => {
  const dir = dirWithoutScript();
  const first = await go(dir);
  writeFileSync(first.tasks[0].out[0], JSON.stringify(fixture.script()));
  assert.equal((await go(dir)).status, 'done');
});

test('a script with an unsourced number goes back to the host with the line named', async () => {
  const dir = dirWithoutScript();
  const first = await go(dir);
  const bad = clone(fixture.script());
  bad.lines[7].text = 'Southern leaders say keep the freeze for forty years.';
  writeFileSync(first.tasks[0].out[0], JSON.stringify(bad));
  const again = await go(dir);
  assert.equal(again.status, 'tasks');
  assert.match(readFileSync(again.tasks[0].prompt, 'utf8'), /l8: states "forty"/);
});
