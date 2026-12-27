import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extractNumbers, monthsIn } from '../../scripts/gates/numbers.mjs';

const values = (text, opts) => extractNumbers(text, opts).map((n) => n.value);

test('digits, number words, and magnitudes give the same value', () => {
  assert.deepEqual(values('22 lakh'), [2200000]);
  assert.deepEqual(values('twenty two lakh'), [2200000]);
  assert.deepEqual(values('2.2 million'), [2200000]);
  assert.deepEqual(values('five hundred forty three seats'), [543]);
  assert.deepEqual(values('543'), [543]);
  assert.deepEqual(values('one hundred and five'), [105]);
});

test('years read as years, and two years in a row stay two', () => {
  assert.deepEqual(values('nineteen seventy one'), [1971]);
  assert.deepEqual(values('twenty twenty six'), [2026]);
  assert.deepEqual(values('from 1971 to 1976'), [1971, 1976]);
});

test('Devanagari and Gujarati digits count', () => {
  assert.deepEqual(values('\u096b\u096a\u0969 seats'), [543]);
  assert.deepEqual(values('\u0ae7\u0ae6 lakh'), [1000000]);
});

test('small spelled counts are incidental, big numbers are not', () => {
  const [one] = extractNumbers('one MP spoke');
  assert.equal(one.incidental, true);
  const [big] = extractNumbers('ten lakh people');
  assert.equal(big.incidental, false);
});

test('a hedge before a number marks it', () => {
  assert.equal(extractNumbers('about ten lakh')[0].hedged, true);
  assert.equal(extractNumbers('ten lakh')[0].hedged, false);
  assert.equal(extractNumbers('about. Ten lakh')[0].hedged, false);
});

test('a day of a month is a date with a month', () => {
  const [d] = extractNumbers('the first of December');
  assert.equal(d.day, true);
  assert.equal(d.month, 12);
  assert.deepEqual(monthsIn('on 3 Dec and in March'), [12, 3]);
  assert.equal(extractNumbers('3rd Dec')[0].day, true);
});

test('splitBig keeps a magnitude apart, as a recogniser writes it', () => {
  assert.deepEqual(values('ten lakh', { splitBig: true }), [10]);
});

test('a spoken decimal is one number, and never incidental', () => {
  assert.deepEqual(values('from three point two eight percent to four point three six percent'), [3.28, 4.36]);
  assert.deepEqual(values('two point five crore'), [25000000]);
  assert.deepEqual(values('one point oh five'), [1.05]);
  assert.equal(extractNumbers('three point two')[0].incidental, false);
  assert.deepEqual(values('at the point of no return'), []);
});
