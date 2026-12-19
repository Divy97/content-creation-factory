import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alignScript } from '../../scripts/voice/timing.mjs';

test('"50%" in the recognised words meets "fifty per cent" in the script', () => {
  const lines = [{ text: 'Every state gets the same fifty per cent more plates.' }];
  const words = 'Every state gets the same 50% more plates.'.split(' ');
  const heard = words.map((text, i) => ({ text, start: i * 0.3, end: i * 0.3 + 0.25 }));
  assert.ok(alignScript({ lines, heard })[0].match >= 0.85);
});
