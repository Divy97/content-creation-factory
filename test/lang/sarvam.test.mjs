import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { RATE } from '../../scripts/voice/mix.mjs';
import { RETRY, SETTINGS, keyOf, languageOf, paceFor, speak, spokenText, transcribe } from '../../scripts/voice/sarvam.mjs';
import { fakeLine } from '../../scripts/voice/fake.mjs';
import { calls, installFakeSarvam } from './fake-sarvam.mjs';
import { withCleanEnv } from '../helpers.mjs';

const hindi = JSON.parse(readFileSync(new URL('../fixtures/lang/hi.script.json', import.meta.url), 'utf8'));
const gujarati = JSON.parse(readFileSync(new URL('../fixtures/lang/gu.script.json', import.meta.url), 'utf8'));
const KEY = 'sk-test-0123456789abcdef';

test('the script of the text picks the language', () => {
  assert.equal(languageOf(hindi.lines[0].text), 'hi-IN');
  assert.equal(languageOf(gujarati.lines[0].text), 'gu-IN');
  assert.equal(languageOf('Parliament has 543 seats.'), null);
  assert.equal(languageOf('543 बेठकો ખ'), 'hi-IN');
});

test('numbers of five digits or more get commas, markup is dropped', () => {
  assert.equal(spokenText('कुल 1250000 लोग, 2026 में।'), 'कुल 1,250,000 लोग, 2026 में।');
  assert.equal(spokenText('एक <short pause> *दो*  तीन'), 'एक दो तीन');
});

test('a delivery note moves the pace a little and the pace stays in range', () => {
  assert.equal(paceFor('flat, almost amused'), SETTINGS.pace);
  assert.ok(paceFor('slower, let the number land') < SETTINGS.pace);
  assert.ok(paceFor('curious, quicker') > SETTINGS.pace);
  assert.equal(paceFor('brisk', 5), 2);
});

test('the cache key changes with the text, the language and the delivery, and with nothing else', () => {
  const l = hindi.lines[0];
  assert.equal(keyOf(l), keyOf({ ...l, id: 'other', factIds: [] }));
  assert.notEqual(keyOf(l), keyOf({ ...l, text: `${l.text} और` }));
  assert.notEqual(keyOf(l), keyOf({ ...l, delivery: 'slower' }));
  assert.notEqual(keyOf({ text: 'સંસદમાં 543 બેઠકો છે.' }), keyOf({ text: 'संसद में 543 सीटें हैं।' }));
  assert.match(keyOf(l), /^[0-9a-f]{16}$/);
});

test('without a key, speaking and listening stop with the setup command', async () => {
  await withCleanEnv({}, async () => {
    const real = globalThis.fetch;
    let requests = 0;
    globalThis.fetch = async () => { requests++; return new Response('{}'); };
    try {
      await assert.rejects(speak([hindi.lines[0]]), (e) => e.code === 'no-key' && /SARVAM_API_KEY is missing/.test(e.message) && /setup-key\.mjs" SARVAM_API_KEY/.test(e.message));
      assert.throws(() => transcribe('/nonexistent.wav', ['संसद']), (e) => e.code === 'no-key' && /setup-key\.mjs" SARVAM_API_KEY/.test(e.message));
      assert.equal(requests, 0, 'no request may leave without a key');
    } finally { globalThis.fetch = real; }
  });
});

test('each line is one request with the key in the header, and the clips come back whole', async () => {
  await withCleanEnv({ SARVAM_API_KEY: KEY }, async () => {
    const restore = installFakeSarvam();
    calls.tts.length = 0;
    try {
      const lines = [hindi.lines[2], { ...hindi.lines[3], delivery: 'brisk' }];
      const clips = await speak(lines);
      assert.equal(calls.tts.length, 2);
      assert.deepEqual(calls.tts[0], { text: lines[0].text, language_code: 'hi-IN', model: SETTINGS.model, speaker: 'shubh', pace: paceFor(lines[0].delivery), speech_sample_rate: RATE, output_audio_codec: 'wav' });
      assert.equal(calls.tts[1].pace, paceFor('brisk'));
      assert.deepEqual(clips.map((c) => c.length), lines.map((l) => fakeLine(l.text).samples.length));
      calls.tts.length = 0;
      await speak([gujarati.lines[0]]);
      assert.equal(calls.tts[0].language_code, 'gu-IN');
      assert.equal(calls.tts[0].speaker, 'ratan');
    } finally { restore(); }
  });
});

const reply = (status, body) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

test('failures say what to do, and never hold the key', async () => {
  await withCleanEnv({ SARVAM_API_KEY: KEY }, async () => {
    const real = globalThis.fetch;
    const saved = { ...RETRY };
    RETRY.waitMs = 1;
    const line = [hindi.lines[0]];
    const cases = [
      [401, { error: { message: `bad key ${KEY}` } }, 'rejected', /rejected the key \(HTTP 401\)/],
      [422, { error: { message: 'speaker not supported' } }, 'rejected', /rejected the request \(HTTP 422\): speaker not supported/],
      [402, { error: { code: 'insufficient_quota_error', message: 'No credits available.' } }, 'quota', /credits are used up.*Lines already made are saved/],
      [429, { error: { code: 'rate_limit_exceeded_error', message: 'Too many requests' } }, 'quota', /rate limit.*Run again in a minute/],
      [500, 'upstream said ' + KEY, undefined, /Sarvam HTTP 500: upstream said \*\*\*/],
    ];
    try {
      for (const [status, body, code, message] of cases) {
        globalThis.fetch = reply(status, body);
        await assert.rejects(speak(line), (e) => {
          assert.equal(e.code, code, `HTTP ${status}`);
          assert.match(e.message, message);
          assert.ok(!e.message.includes(KEY), `HTTP ${status} leaked the key`);
          return true;
        });
      }
    } finally { globalThis.fetch = real; Object.assign(RETRY, saved); }
  });
});

test('a rate limit is retried before it gives up', async () => {
  await withCleanEnv({ SARVAM_API_KEY: KEY }, async () => {
    const real = globalThis.fetch;
    const saved = { ...RETRY };
    RETRY.waitMs = 1;
    let n = 0;
    globalThis.fetch = async () => { n++; return new Response('{"error":{"message":"slow down"}}', { status: 429 }); };
    try {
      await assert.rejects(speak([hindi.lines[0]]), (e) => e.code === 'quota');
      assert.equal(n, RETRY.attempts);
    } finally { globalThis.fetch = real; Object.assign(RETRY, saved); }
  });
});
