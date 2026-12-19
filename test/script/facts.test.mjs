import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LENGTH, checkScript, estimateSeconds } from '../../scripts/gates/facts.mjs';
import { clone, fixture } from './helpers.mjs';

const run = (edit) => {
  const script = clone(fixture.story());
  const brief = clone(fixture.brief());
  const ledger = clone(fixture.ledger());
  edit?.({ script, brief, ledger });
  return checkScript({ script, brief, ledger });
};
const line = (script, id) => script.lines.find((l) => l.id === id);
const has = (reasons, re) => assert.ok(reasons.some((r) => re.test(r)), `expected ${re}, got ${JSON.stringify(reasons)}`);
const lacks = (reasons, re) => assert.ok(!reasons.some((r) => re.test(r)), `did not expect ${re}, got ${JSON.stringify(reasons)}`);

test('a clean script passes', () => assert.deepEqual(run(), []));

test('a number with no fact id fails and names the line', () => {
  const reasons = run(({ script }) => { Object.assign(line(script, 'l9'), { text: 'Southern leaders say keep the freeze for forty years.' }); });
  has(reasons, /^l9: states "forty", and no cited fact \(F8\) has that number/);
});

test('an unsourced number on a line that cites another fact fails', () => {
  const reasons = run(({ script }) => { line(script, 'l7').text = 'So today, the average MP speaks for about twenty five lakh people in forty states.'; });
  has(reasons, /^l7: states "forty", and no cited fact \(F5\) has that number/);
});

test('a big number with no fact id names the fact that owns it', () => {
  const reasons = run(({ script }) => { Object.assign(line(script, 'l10'), { text: 'So who loses a seat out of five hundred forty three?' }); });
  has(reasons, /^l10: states "five hundred forty three" but cites no fact\. F1 has that number/);
});

test('a number that belongs to another fact says which one to add', () => {
  const reasons = run(({ script }) => { line(script, 'l7').factIds = []; });
  has(reasons, /^l7: states "twenty five lakh" but cites no fact/);
  const other = run(({ script }) => { line(script, 'l7').factIds = ['F4']; });
  has(other, /^l7: states "twenty five lakh", which is a number of F5\. Add F5/);
});

test('a number close to the fact but not hedged fails', () => {
  const reasons = run(({ script }) => { line(script, 'l7').text = 'So today, the average MP speaks for twenty four lakh, give or take.'; });
  has(reasons, /^l7: .*twenty four lakh.*not exactly what F5 says/);
});

test('a must-say fact in no line fails', () => {
  const reasons = run(({ script }) => {
    script.lines = script.lines.filter((l) => l.id !== 'l7');
    line(script, 'l8').text = 'In plain words, a redraw by population would move seats north, say analysts, and each MP would speak for more people.';
  });
  has(reasons, /^must-say fact F5 .* appears in no line/);
});

test('a must-say fact that is cited but never states its number fails', () => {
  const reasons = run(({ script }) => { line(script, 'l7').text = 'So today, the average MP speaks for far more people.'; });
  has(reasons, /^must-say fact F5 is cited by l7 but no line says any of its numbers/);
});

test('a medium confidence fact needs attribution', () => {
  const reasons = run(({ script }) => { line(script, 'l8').text = 'In plain words, a redraw by population would move seats north.'; });
  has(reasons, /^l8: cites F7, which is medium confidence, but does not attribute it/);
});

test('a citation of a fact that is not in the ledger fails', () => {
  has(run(({ script }) => { line(script, 'l6').factIds = ['F99']; }), /^l6: cites F99, which is not in the ledger/);
});

test('a date in a month the fact does not name fails', () => {
  const reasons = run(({ script, ledger }) => {
    ledger.facts[2].claim = 'The 84th Amendment extended the freeze until the first census after 2026, on the 21st of February.';
    Object.assign(line(script, 'l9'), { text: 'The freeze lasts from the twenty first of March, say southern leaders.', factIds: ['F3'] });
  });
  has(reasons, /^l9: .* is a date in a month that F3 does not name/);
});

test('text a voice reads badly fails', () => {
  has(run(({ script }) => { line(script, 'l9').text = 'Southern leaders say keep the freeze \u2014 for now.'; }), /^l9: the text has/);
});

test('the script is checked against 25 to 120 s, not against the brief', () => {
  const reasons = run(({ brief }) => { brief.seconds = 120; });
  assert.deepEqual(reasons, [], 'a 44 s script is fine for a brief that guessed 120 s');
  assert.deepEqual(run(({ brief }) => { brief.seconds = 30; }), []);
});

/** Pads the story with plain filler lines until it is about `target` seconds spoken. Only the length is under test. */
const grownTo = (target) => ({ script }) => {
  const filler = { text: 'Each stitch is one small beat of the story told aloud here.', factIds: [], delivery: 'even' };
  while (estimateSeconds(script.lines) < target) script.lines.splice(script.lines.length - 2, 0, { ...filler });
  script.lines.forEach((l, i) => { l.id = `l${i + 1}`; });
};

test('a script near 100 s fits, because length is the script\'s to decide', () => {
  const reasons = run(grownTo(100));
  lacks(reasons, /ceiling|minimum|lines, it needs/);
});

test('a script over 120 s fails with how many words to cut', () => {
  const reasons = run(grownTo(126));
  has(reasons, new RegExp(`ceiling is ${LENGTH.max} s\\. It has \\d+ words\\. Cut at least \\d+ words`));
});

test('a script under 25 s fails with how many words to add', () => {
  const reasons = run(({ script }) => {
    script.lines = script.lines.slice(0, 8);
    script.lines.forEach((l) => { l.text = l.text.split(' ').slice(0, 3).join(' '); l.factIds = []; });
  });
  has(reasons, new RegExp(`minimum is ${LENGTH.min} s\\. It has \\d+ words\\. Add at least \\d+ words`));
});

test('a script can have up to 36 lines and no more', () => {
  const many = (n) => ({ script }) => {
    while (script.lines.length < n) script.lines.splice(script.lines.length - 1, 0, { id: 'x', text: 'A plain beat.', factIds: [], delivery: 'even' });
    script.lines.forEach((l, i) => { l.id = `l${i + 1}`; });
  };
  lacks(run(many(36)), /the script has \d+ lines/);
  has(run(many(37)), /the script has 37 lines, it needs 8 to 36/);
  has(run(({ script }) => { script.lines = script.lines.slice(0, 7); }), /the script has 7 lines, it needs 8 to 36/);
});

test('a hook longer than 10 words fails', () => {
  has(run(({ script }) => { line(script, 'l1').text = 'Does your vote really count for less than the vote of your cousin down south?'; }), /^l1: the hook has \d+ words .* 10 words or fewer/);
  lacks(run(), /the hook has/);
});

test('the last line must be a call to action with no fact', () => {
  has(run(({ script }) => { line(script, 'l11').text = 'That is the whole story.'; }), /^l11: the last line is the call to action.*"follow" and "share"/);
  has(run(({ script }) => { line(script, 'l11').text = 'Follow for more explainers like this.'; }), /^l11: the last line is the call to action/);
  has(run(({ script }) => { line(script, 'l11').factIds = ['F6']; }), /^l11: the call to action states no fact/);
  lacks(run(({ script }) => { line(script, 'l11').text = 'FOLLOW us for more explainers, and SHARE it with a friend who plans to vote.'; }), /call to action/);
});

test('the story checks apply to English only, so a translation is not held to them', () => {
  const reasons = run(({ script, brief }) => {
    brief.lang = 'hi';
    line(script, 'l11').text = 'और जानने के लिए जुड़िए।';
    line(script, 'l1').text = 'क्या आपका वोट आपके चचेरे भाई के वोट से कम गिना जाता है, इस बारे में आज बात करते हैं भाई?';
  });
  lacks(reasons, /call to action|the hook has|numbers/);
});

test('more spoken numbers than the limit fail, naming the numbers and the lines', () => {
  const reasons = run(({ script, ledger }) => {
    line(script, 'l9').text = 'In twenty twenty six, say southern leaders, the freeze ends.';
    line(script, 'l9').factIds = ['F3', 'F8'];
    ledger.facts.find((f) => f.id === 'F3').confidence = 'high';
  });
  has(reasons, /^the script speaks 4 numbers \("five hundred forty three", "nineteen seventy one", "twenty five lakh", "twenty twenty six"\) and the limit is 3.*"twenty twenty six" \(l9\)/);
});

test('a repeated number counts once, and a small spelled count is not a number', () => {
  const reasons = run(({ script }) => {
    line(script, 'l10').text = 'That deal decides whose say counts for less, out of five hundred forty three.';
    line(script, 'l10').factIds = ['F1'];
    line(script, 'l6').text = 'Meanwhile one southern state grew slowly, and two northern states did not.';
  });
  lacks(reasons, /the script speaks/);
});

test('must-say numbers beyond three are allowed, and only those', () => {
  const ledger = (l) => { l.mustSay = ['F1', 'F2', 'F3', 'F5']; };
  const noExtra = run(({ script, ledger: l }) => {
    ledger(l);
    Object.assign(line(script, 'l9'), { text: 'The freeze lasts until the first census after twenty twenty six, say southern leaders.', factIds: ['F3', 'F8'] });
  });
  lacks(noExtra, /the script speaks/);
  const extra = run(({ script, ledger: l }) => {
    ledger(l);
    Object.assign(line(script, 'l9'), { text: 'The freeze lasts until twenty twenty six, say southern leaders, so forty states wait.', factIds: ['F3', 'F8'] });
  });
  has(extra, /the script speaks 5 numbers .* the limit is 4/);
});

test('a content word repeated in neighbouring lines fails and names the word', () => {
  const reasons = run(({ script }) => {
    line(script, 'l7').text = 'So today, the average MP speaks for about twenty five lakh people in the south.';
  });
  has(reasons, /^l6 and l7 both use "south"\. Reword one/);
  has(run(({ script }) => { line(script, 'l8').text = 'In plain words, a redraw by population would move seats north, say analysts, and add more people.'; line(script, 'l7').text = 'So today, the average MP speaks for about twenty five lakh people.'; }), /^l7 and l8 both use "people"/);
});

test('a plural repeats a word too', () => {
  const reasons = run(({ script }) => {
    line(script, 'l4').text = 'Each child is a state, each sweater its seat, the pattern an old headcount.';
    line(script, 'l5').text = 'In nineteen seventy one, India froze the count. Nobody has knitted another sweaters since.';
  });
  has(reasons, /^l4 and l5 both use "sweater"/);
});

test('words in lines that are not neighbours may repeat, and so may the second-last line echo line 1', () => {
  assert.deepEqual(run(), [], 'seats sits in l2, l4 and l8 and the story passes');
  lacks(run(({ script }) => { line(script, 'l9').text = 'Southern leaders say keep the freeze, so does your vote count.'; line(script, 'l10').text = 'That deal decides whether your vote counts for less.'; }), /l9 and l10 both use "vote"|l9 and l10 both use "count"/);
});

test('the second-last line may echo line 1 but the call to action may not repeat it', () => {
  has(run(({ script }) => { line(script, 'l10').text = 'That deal decides whose votes count.'; line(script, 'l11').text = 'Follow for more explainers about votes, and share it with someone who votes.'; }), /^l10 and l11 both use "vote"/);
});

test('a missing delivery note and a missing caption fail', () => {
  const reasons = run(({ script }) => { delete line(script, 'l2').delivery; delete script.caption; });
  has(reasons, /^l2: it needs a delivery note/);
  has(reasons, /needs a caption/);
});
