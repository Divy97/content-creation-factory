import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alignScript } from '../../scripts/voice/timing.mjs';

const at = (words) => words.map((text, i) => ({ text, start: i * 0.3, end: i * 0.3 + 0.25 }));

test('"26 लाख" in the script meets "26,00,000" from the recogniser', () => {
  const lines = [{ text: 'बिहार में करीब 26 लाख लोग खड़े हैं।' }];
  const heard = at('बिहार में करीब 26,00,000 लोग खड़े हैं।'.split(' '));
  assert.ok(alignScript({ lines, heard })[0].match >= 0.85);
});

test('"17 लाख" meets "17,00,000" mid-sentence, and a wrong number does not', () => {
  const lines = [{ text: 'केरल में करीब 17 लाख।' }];
  assert.ok(alignScript({ lines, heard: at('केरल में करीब 17,00,000'.split(' ')) })[0].match >= 0.85);
  assert.ok(alignScript({ lines, heard: at('केरल में करीब 7,00,000'.split(' ')) })[0].match < 0.85);
});

test('"50 प्रतिशत" in the script meets "50%" from the recogniser', () => {
  const lines = [{ text: 'हर राज्य को बराबर 50 प्रतिशत ज़्यादा प्लेटें मिलेंगी।' }];
  const heard = at('हर राज्य को बराबर 50% ज़्यादा प्लेटें मिलेंगी।'.split(' '));
  assert.ok(alignScript({ lines, heard })[0].match >= 0.85);
});

test('"177-65" in one recognised token meets "one hundred seventy seven to sixty five"', () => {
  const lines = [{ text: 'Rajya Sabha, one hundred seventy seven to sixty five.' }];
  const heard = at('Rajya Sabha, 177-65.'.split(' '));
  assert.ok(alignScript({ lines, heard })[0].match >= 0.85);
});
