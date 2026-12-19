import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkCard, describe, numbersIn } from '../../scripts/judge/facts.mjs';
import { runWith } from './stubrun.mjs';

const ledger = runWith().json('ledger.json');
const card = (over) => ({
  title: 't', logline: 'l', proposition: 'p', world: 'w', device: 'd', hook: 'h', peak: 'k', end: 'e',
  whyNotCliche: 'n', factIds: ['F13', 'F8', 'F7', 'F2', 'F4'], ...over,
});
const bad = (text, ids) => checkCard(card({ peak: text, ...(ids && { factIds: ids }) }), ledger).map((p) => p.text);

test('lakh and crore forms compare by value', () => {
  assert.deepEqual(numbersIn('22 lakh and 2.2 million and 2,20,000')[1].values, [2200000]);
  assert.deepEqual(bad('one MP for 22 lakh people'), []);
  assert.deepEqual(bad('one MP for 2.2 million people'), []);
  assert.deepEqual(bad('one MP for 22 lakh and 12 lakh people'), []);
  assert.deepEqual(bad('one MP for 25 lakh people'), ['25 lakh']);
  assert.deepEqual(bad('one MP for 2 crore people'), ['2 crore']);
  assert.deepEqual(bad('twenty two lakh people'), []);
  assert.deepEqual(bad('twenty five lakh people'), ['twenty five lakh']);
});

test('years, percentages and counts come from cited facts', () => {
  assert.deepEqual(bad('stamped 1971, valid until 2051'), []);
  assert.deepEqual(bad('a 55 year old rule'), ['55']);
  assert.deepEqual(bad('a census 80 years old'), ['80']);
  assert.deepEqual(bad('a census 80 years old', ['F13', 'F8', 'F15', 'F2', 'F4', 'F7']), []);
  assert.deepEqual(bad('50% bigger'), ['50 %']);
  assert.deepEqual(bad('50% bigger', ['F5', 'F13', 'F8', 'F2', 'F4', 'F7']), []);
  assert.deepEqual(bad('14 of 28 states'), []);
  assert.deepEqual(bad('543 to about 824 seats'), []);
  assert.deepEqual(bad('363-166 on 1 Dec 2026'), []);
});

test('a number cited by another fact gets a hint to cite it', () => {
  const [p] = checkCard(card({ peak: 'the census is 80 years old' }), ledger);
  assert.match(p.hint, /cite F15/);
});

test('one, two, durations and storyboard counts are not claims', () => {
  assert.deepEqual(bad('first 2 s: a close-up'), []);
  assert.deepEqual(bad('hold for 3 s, then 0.5 s'), []);
  assert.deepEqual(bad('two hands, one pot, 1 MP, 2 loaves'), []);
  assert.deepEqual(bad('shot 4 then (3) a cut at 5 a.m. in 9:16'), []);
  assert.deepEqual(bad('5 beats and 6 frames'), []);
  assert.deepEqual(bad('a 5-litre pot'), ['5']);
  assert.deepEqual(bad('rises 3 times'), ['3']);
});

test('ids and fractions are left alone', () => {
  assert.deepEqual(bad('C07 and F13 and G2 carry it'), []);
  assert.deepEqual(bad('a 1/3 slice'), []);
});

test('a range takes the unit of its end', () => {
  assert.deepEqual(bad('between 12 to 22 lakh people'), []);
});

test('an unknown fact id is a problem', () => {
  const ps = checkCard(card({ factIds: ['F99'] }), ledger);
  assert.match(describe(ps)[0], /F99 is not in the ledger/);
});

test('every text field is scanned', () => {
  for (const field of ['title', 'logline', 'proposition', 'world', 'device', 'hook', 'end', 'whyNotCliche']) {
    const ps = checkCard(card({ [field]: 'with 777 things' }), ledger);
    assert.equal(ps[0]?.field, field, field);
  }
});
