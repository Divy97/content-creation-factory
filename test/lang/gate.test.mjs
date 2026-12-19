import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkScript } from '../../scripts/gates/facts.mjs';
import { extractNumbers } from '../../scripts/gates/numbers.mjs';

const read = (rel) => JSON.parse(readFileSync(new URL(`../fixtures/${rel}`, import.meta.url), 'utf8'));
const ledger = read('script/ledger.json');
const brief = read('script/brief.json');
const values = (text) => extractNumbers(text).map((n) => n.value);
const edit = (script, id, from, to) => ({ ...script, lines: script.lines.map((l) => (l.id === id ? { ...l, text: l.text.replace(from, to) } : l)) });

for (const lang of ['hi', 'gu']) {
  test(`${lang}: the translated fixture passes the same fact gate as the English script`, () => {
    assert.deepEqual(checkScript({ script: read(`lang/${lang}.script.json`), ledger, brief: { ...brief, lang } }), []);
  });
}

test('lakh and crore words in Hindi and Gujarati carry their magnitude, in either spelling of the nukta letters', () => {
  assert.deepEqual(values('करीब 10 लाख लोग'), [1e6]);
  assert.deepEqual(values('૧૦ લાખ લોકો'), [1e6]);
  assert.deepEqual(values('२५ लाख'), [2.5e6]);
  assert.deepEqual(values('3 करोड\u095C'), [3e7]);
  assert.deepEqual(values('3 करोड\u093C'), [3e7]);
  assert.deepEqual(values('3 કરોડ'), [3e7]);
  assert.deepEqual(values('5 हज\u093Cार'), [5000]);
  assert.deepEqual(values('2 હજાર'), [2000]);
  assert.deepEqual(values('2 सौ'), [200]);
  assert.deepEqual(values('2.2 million'), [2.2e6], 'English is as before');
});

test('a wrong number in Hindi or Gujarati is named, like in English', () => {
  const hi = read('lang/hi.script.json');
  const gu = read('lang/gu.script.json');
  const wrongHi = checkScript({ script: edit(hi, 'l3', '10 लाख', '12 लाख'), ledger, brief: { ...brief, lang: 'hi' } });
  assert.match(wrongHi.join('\n'), /l3: .*"12 लाख"/);
  const wrongGu = checkScript({ script: edit(gu, 'l1', '543', '540'), ledger, brief: { ...brief, lang: 'gu' } });
  assert.match(wrongGu.join('\n'), /l1: .*"540"/);
  // Without the unit the number is 10, not ten lakh, so it no longer matches fact F4.
  assert.match(checkScript({ script: edit(hi, 'l3', '10 लाख', '10'), ledger, brief: { ...brief, lang: 'hi' } }).join('\n'), /l3: states "10"/);
});

test('a medium confidence fact needs a hedge or a source in Hindi and Gujarati', () => {
  const hi = checkScript({ script: edit(read('lang/hi.script.json'), 'l4', 'करीब ', ''), ledger, brief: { ...brief, lang: 'hi' } });
  assert.ok(hi.some((r) => /l4: cites F5, which is medium confidence, but does not attribute it/.test(r)), hi.join('\n'));
  const gu = checkScript({ script: edit(read('lang/gu.script.json'), 'l4', 'લગભગ ', ''), ledger, brief: { ...brief, lang: 'gu' } });
  assert.ok(gu.some((r) => /l4: cites F5, which is medium confidence, but does not attribute it/.test(r)), gu.join('\n'));
});

test('a translation is not held to the English story rules: no follow and share, no hook length, no number cap', () => {
  const hi = read('lang/hi.script.json');
  const changed = edit(hi, 'l10', '543 सीटें।', 'अब।');
  const reasons = checkScript({ script: changed, ledger, brief: { ...brief, lang: 'hi' } });
  assert.deepEqual(reasons, []);
  const english = checkScript({ script: changed, ledger, brief });
  assert.ok(english.some((r) => /call to action/.test(r)), 'the same lines in an English run do fail');
});
