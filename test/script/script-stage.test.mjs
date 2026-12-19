import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { next } from '../../scripts/run/runner.mjs';
import scriptStage, { listenReasons } from '../../scripts/stages/script.mjs';
import { clone, fixture, newRun } from './helpers.mjs';

const card = { id: 'C07', title: 'The Frozen Ledger', probability: 0.04, logline: 'A ledger that cannot be erased.', proposition: 'The freeze is a deal.',
  world: 'A cut-paper ledger', device: 'ledger', hook: 'a ledger page with 543 rows', peak: 'rows multiply', end: 'the page stops again', factIds: ['F1'], whyNotCliche: 'x' };
const go = (dir) => next(dir, { log: () => {}, stagesFor: () => [{ id: 'script', load: async () => scriptStage() }] });
const dirWithoutScript = () => newRun({ 'pick.json': { conceptId: 'C07' }, 'pool.json': [card], 'script.json': null });
const goodListen = { message: 'Seats in Parliament are frozen on an old count, so some votes count less.', stake: 'Voters in fast growing states have less say than others.',
  metaphor: 'Each grandchild is a state, the sweater is its seats, the pattern is the old count.', confusing: [], clarity: 5 };
const put = (task, data) => writeFileSync(task.out[0], JSON.stringify(data));
const prompt = (task) => readFileSync(task.prompt, 'utf8');

/** Runs the stage to the reader task: a writer task, a good script, then the reader task. */
async function toReader(dir = dirWithoutScript()) {
  const first = await go(dir);
  put(first.tasks[0], fixture.story());
  return { dir, reader: await go(dir) };
}

test('with no script the stage hands the host one writer task that names the concept, the facts, and the output', async () => {
  const dir = dirWithoutScript();
  const r = await go(dir);
  assert.equal(r.status, 'tasks');
  assert.equal(r.tasks.length, 1);
  assert.equal(r.tasks[0].id, 'script');
  assert.equal(r.tasks[0].tier, 'best');
  const text = prompt(r.tasks[0]);
  assert.match(text, /The Frozen Ledger/);
  assert.match(text, /F1 \(high, MUST SAY\): The Lok Sabha has 543 elected seats/);
  assert.match(text, /F5 \(medium, MUST SAY\)/);
  assert.match(text, /8 to 36 lines/);
  assert.ok(r.tasks[0].out[0].endsWith('script.json'));
  assert.doesNotMatch(text, /\u2014/);
});

test('the writer prompt asks for a stake, a promise, a spoken metaphor map, few numbers, and a call to action', async () => {
  const text = prompt((await go(dirWithoutScript())).tasks[0]);
  assert.match(text, /Line 1 is the hook\. It is spoken in the first 3 seconds, so at most 9 words/);
  assert.match(text, /By the end of line 2.*the viewer knows what this video will explain/);
  assert.match(text, /Map the metaphor out loud, once, early/);
  assert.match(text, /real-world consequence plainly/);
  assert.match(text, /at most 3 spoken numbers/);
  assert.match(text, /Do not repeat a content word in two lines that sit next to each other/);
  assert.match(text, /The last line is the call to action/);
  assert.match(text, /Follow for more explainers like this, and share it with someone who votes/);
});

test('the writer prompt gives the length as a ceiling with a word budget, not the brief seconds as a target', async () => {
  const dir = dirWithoutScript();
  const text = prompt((await go(dir)).tasks[0]);
  assert.match(text, /hard ceiling is 120 s and the floor is 25 s/);
  assert.match(text, /Typical is 45 to 90 s/);
  assert.match(text, /\d+ words is the 120 s ceiling/);
  assert.match(text, /Length guide from the brief: about 44 s\. It is a guide only/);
  assert.doesNotMatch(text, /about \d+ to \d+ words in all/);
});

test('a script that passes its checks is not done yet: a cold reader gets only the spoken lines', async () => {
  const { reader } = await toReader();
  assert.equal(reader.status, 'tasks');
  assert.equal(reader.tasks.length, 1);
  assert.equal(reader.tasks[0].id, 'listen');
  assert.equal(reader.tasks[0].tier, 'best');
  assert.ok(reader.tasks[0].out[0].endsWith('listen.json'));
  const text = prompt(reader.tasks[0]);
  for (const l of fixture.story().lines) assert.ok(text.includes(`${l.id}: ${l.text}`), `${l.id} is in the reader prompt`);
  for (const secret of ['Frozen Ledger', 'Delimitation', 'delimitation', 'freeze is a deal', 'F1 (', 'MUST SAY', 'Audience', 'young Indian', 'flat, almost amused', 'steady, promising']) {
    assert.ok(!text.includes(secret), `the reader must not see "${secret}"`);
  }
  assert.match(text, /honest and strict/);
  assert.doesNotMatch(text, /\u2014/);
});

test('a good listen.json finishes the stage', async () => {
  const { dir, reader } = await toReader();
  put(reader.tasks[0], goodListen);
  assert.equal((await go(dir)).status, 'done');
});

test('a script that fails its checks goes back to the writer and no reader is asked', async () => {
  const dir = dirWithoutScript();
  const first = await go(dir);
  const bad = clone(fixture.story());
  bad.lines[8].text = 'Southern leaders say keep the freeze for forty years.';
  put(first.tasks[0], bad);
  const again = await go(dir);
  assert.equal(again.status, 'tasks');
  assert.equal(again.tasks.length, 1);
  assert.equal(again.tasks[0].id, 'script', 'the writer is asked again, not the reader');
  assert.match(prompt(again.tasks[0]), /l9: states "forty"/);
  assert.ok(!existsSync(join(dir, 'prompts/script/listen.md')), 'no reader prompt was made');
  assert.ok(!existsSync(join(dir, 'listen.json')));
  const stale = readdirSync(join(dir, '.stale'), { recursive: true }).join(' ');
  assert.match(stale, /script\.json/);
});

test('a script that is not valid JSON goes back to the writer and no reader is asked', async () => {
  const dir = dirWithoutScript();
  const first = await go(dir);
  writeFileSync(first.tasks[0].out[0], '{ nope');
  const again = await go(dir);
  assert.equal(again.tasks[0].id, 'script');
  assert.match(prompt(again.tasks[0]), /script\.json is not valid JSON/);
});

test('a reader who is confused sends the script back to the writer with the reader\'s words quoted', async () => {
  const { dir, reader } = await toReader();
  put(reader.tasks[0], { message: 'Something about grandmothers and Parliament.', stake: 'unclear', metaphor: 'unclear',
    confusing: [{ line: 'l4', why: 'I did not know what the pattern stands for' }], clarity: 2 });
  const again = await go(dir);
  assert.equal(again.status, 'tasks');
  assert.equal(again.tasks[0].id, 'script');
  const text = prompt(again.tasks[0]);
  assert.match(text, /Something about grandmothers and Parliament\./);
  assert.match(text, /Clarity 2 of 5/);
  assert.match(text, /could not tell what is at stake/);
  assert.match(text, /could not tell what the metaphor stands for/);
  assert.match(text, /confused at l4: I did not know what the pattern stands for/);
  const stale = readdirSync(join(dir, '.stale'), { recursive: true }).join(' ');
  assert.match(stale, /script\.json/);
  assert.match(stale, /listen\.json/);
  assert.ok(!existsSync(join(dir, 'listen.json')) && !existsSync(join(dir, 'script.json')));
});

test('the reader is not shown the writer\'s retry reasons when it is asked again', async () => {
  const { dir, reader } = await toReader();
  put(reader.tasks[0], { ...goodListen, clarity: 3 });
  const writer = await go(dir);
  assert.equal(writer.tasks[0].id, 'script');
  put(writer.tasks[0], fixture.story());
  const again = await go(dir);
  assert.equal(again.tasks[0].id, 'listen');
  const text = prompt(again.tasks[0]);
  assert.doesNotMatch(text, /last attempt failed/);
  assert.doesNotMatch(text, /Clarity 3 of 5/);
});

test('a reader that keeps failing the script ends in a failed stage after three attempts', async () => {
  const { dir, reader } = await toReader();
  let r = reader;
  for (let i = 0; i < 2; i++) {
    put(r.tasks[0], { ...goodListen, clarity: 2 });
    const w = await go(dir);
    assert.equal(w.tasks[0].id, 'script');
    put(w.tasks[0], fixture.story());
    r = await go(dir);
    assert.equal(r.tasks[0].id, 'listen');
  }
  put(r.tasks[0], { ...goodListen, clarity: 2 });
  const last = await go(dir);
  assert.equal(last.status, 'failed');
  assert.match(last.errors.join(' '), /Clarity 2 of 5/);
});

test('listenReasons: a clear reader passes, and every kind of trouble is named', () => {
  assert.deepEqual(listenReasons(goodListen), []);
  assert.match(listenReasons({ ...goodListen, clarity: 3 })[0], /"Seats in Parliament are frozen.*"Voters in fast growing states.*Each grandchild.*Clarity 3 of 5/);
  assert.equal(listenReasons({ ...goodListen, clarity: 4 }).length, 0, '4 passes');
  assert.match(listenReasons({ ...goodListen, stake: 'Unclear.' }).join(' '), /Seats in Parliament are frozen.*could not tell what is at stake/);
  assert.match(listenReasons({ ...goodListen, metaphor: ' unclear ' }).join(' '), /could not tell what the metaphor stands for/);
  assert.equal(listenReasons({ ...goodListen, confusing: [{ line: 'l2', why: 'what is a seat' }] }).length, 0, 'a clear reader may still nitpick');
  assert.match(listenReasons({ ...goodListen, clarity: 3, confusing: [{ line: 'l2', why: 'what is a seat' }] }).join(' '), /confused at l2: what is a seat/);
  assert.equal(listenReasons({ ...goodListen, stake: 'Nobody is hurt, which is unclear to me' }).length, 0, 'only an answer that is just "unclear" counts');
});

test('listenReasons: a listen.json of the wrong shape is refused', () => {
  assert.match(listenReasons(null)[0], /must be a JSON object/);
  assert.match(listenReasons({ ...goodListen, clarity: 4.5 }).join(' '), /clarity must be a whole number from 1 to 5/);
  assert.match(listenReasons({ ...goodListen, clarity: 6 }).join(' '), /clarity must be a whole number/);
  assert.match(listenReasons({ ...goodListen, message: '' }).join(' '), /message must be a non-empty string/);
  assert.match(listenReasons({ ...goodListen, confusing: 'none' }).join(' '), /confusing must be a list/);
  assert.match(listenReasons({ ...goodListen, confusing: [{ line: 'l3' }] }).join(' '), /confusing\[0\] must be/);
  const { stake: _s, ...noStake } = goodListen;
  assert.match(listenReasons(noStake).join(' '), /stake must be a non-empty string/);
});
