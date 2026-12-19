import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkScript } from '../../scripts/gates/facts.mjs';
import { clone, fixture } from './helpers.mjs';

const run = (edit) => {
  const script = clone(fixture.script());
  const brief = clone(fixture.brief());
  const ledger = clone(fixture.ledger());
  edit?.({ script, brief, ledger });
  return checkScript({ script, brief, ledger });
};
const line = (script, id) => script.lines.find((l) => l.id === id);
const has = (reasons, re) => assert.ok(reasons.some((r) => re.test(r)), `expected ${re}, got ${JSON.stringify(reasons)}`);

test('a clean script passes', () => assert.deepEqual(run(), []));

test('a number with no fact id fails and names the line', () => {
  const reasons = run(({ script }) => { Object.assign(line(script, 'l8'), { text: 'Southern leaders say keep the freeze for forty years.' }); });
  has(reasons, /^l8: states "forty", and no cited fact \(F8\) has that number/);
});

test('an unsourced number on a line that cites another fact fails', () => {
  const reasons = run(({ script }) => { line(script, 'l3').text = 'Back then, one MP spoke for about ten lakh people in forty states.'; });
  has(reasons, /^l3: states "forty", and no cited fact \(F4\) has that number/);
});

test('a big number with no fact id names the fact that owns it', () => {
  const reasons = run(({ script }) => { Object.assign(line(script, 'l9'), { text: 'So who loses a seat out of five hundred forty three?' }); });
  has(reasons, /^l9: states "five hundred forty three" but cites no fact\. F1 has that number/);
});

test('a number that belongs to another fact says which one to add', () => {
  const reasons = run(({ script }) => { line(script, 'l3').factIds = []; });
  has(reasons, /^l3: states "ten lakh" but cites no fact/);
  const other = run(({ script }) => { line(script, 'l4').factIds = ['F4']; });
  has(other, /^l4: states "twenty five lakh", which is a number of F5\. Add F5/);
});

test('a number close to the fact but not hedged fails', () => {
  const reasons = run(({ script }) => { line(script, 'l4').text = 'Today, the average MP speaks for twenty four lakh, give or take.'; });
  has(reasons, /^l4: .*twenty four lakh.*not exactly what F5 says/);
});

test('a must-say fact in no line fails', () => {
  const reasons = run(({ script }) => {
    script.lines = script.lines.filter((l) => l.id !== 'l4');
    line(script, 'l5').text = 'Why the gap? The south grew slowly, and the north did not, so the average MP speaks for more people.';
  });
  has(reasons, /^must-say fact F5 .* appears in no line/);
});

test('a must-say fact that is cited but never states its number fails', () => {
  const reasons = run(({ script }) => { line(script, 'l4').text = 'Today, the average MP speaks for far more people.'; });
  has(reasons, /^must-say fact F5 is cited by l4 but no line says any of its numbers/);
});

test('a medium confidence fact needs attribution', () => {
  const reasons = run(({ script }) => { line(script, 'l7').text = 'A redraw by population would move seats north.'; });
  has(reasons, /^l7: cites F7, which is medium confidence, but does not attribute it/);
});

test('a citation of a fact that is not in the ledger fails', () => {
  has(run(({ script }) => { line(script, 'l9').factIds = ['F99']; }), /^l9: cites F99, which is not in the ledger/);
});

test('a date in a month the fact does not name fails', () => {
  const reasons = run(({ script, ledger }) => {
    ledger.facts[2].claim = 'The 84th Amendment extended the freeze until the first census after 2026, on the 21st of February.';
    line(script, 'l6').text = 'The freeze lasts until the first census after twenty twenty six, from the twenty first of March.';
  });
  has(reasons, /^l6: .* is a date in a month that F3 does not name/);
});

test('text a voice reads badly fails', () => {
  has(run(({ script }) => { line(script, 'l8').text = 'Southern leaders say keep the freeze \u2014 for now.'; }), /^l8: the text has/);
});

test('a script that is too long for the brief fails with how many words to cut', () => {
  has(run(({ brief }) => { brief.seconds = 30; }), /Cut \d+ words/);
});

test('a script that is too short for the brief fails with how many words to add', () => {
  has(run(({ brief }) => { brief.seconds = 60; }), /Add \d+ words/);
});

test('the last line must echo the first', () => {
  has(run(({ script }) => { line(script, 'l10').text = 'The deal runs out soon.'; line(script, 'l10').factIds = []; }), /last line shares no word/);
});

test('a missing delivery note and a missing caption fail', () => {
  const reasons = run(({ script }) => { delete line(script, 'l2').delivery; delete script.caption; });
  has(reasons, /^l2: it needs a delivery note/);
  has(reasons, /needs a caption/);
});
