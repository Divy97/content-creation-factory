import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { SETTINGS, VoiceError, cacheKey, keyOf, pcmFrom, speak } from '../../scripts/voice/gemini.mjs';
import { wavBuffer } from '../../scripts/voice/mix.mjs';

const pcm = (n = 2400) => Int16Array.from({ length: n }, (_, i) => Math.round(8000 * Math.sin(i / 8)));
const ok = (samples) => new Response(JSON.stringify({ steps: [{ type: 'model_output', content: [{ type: 'audio', data: Buffer.from(samples.buffer).toString('base64') }] }] }), { status: 200 });
const fakeKey = 'test-key-value-not-real';

// loadKeys() reads the environment first, so a throwaway config dir keeps the real key file out of the test.
function withKey(fn) {
  const saved = { dir: process.env.FACTORY_CONFIG_DIR, key: process.env.GEMINI_API_KEY, fetch: globalThis.fetch };
  process.env.FACTORY_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'factory-keys-'));
  return Promise.resolve(fn()).finally(() => {
    for (const [k, v] of [['FACTORY_CONFIG_DIR', saved.dir], ['GEMINI_API_KEY', saved.key]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    globalThis.fetch = saved.fetch;
  });
}
const keysAvailable = async () => { try { await import('../../scripts/keys.mjs'); return true; } catch { return false; } };
const lines = [{ text: 'One.', delivery: 'flat' }, { text: 'Two.', delivery: 'warm' }];

test('the cache key changes with the text and the delivery, and with nothing else', () => {
  assert.equal(cacheKey('a', 'x'), cacheKey('a', 'x'));
  assert.notEqual(cacheKey('a', 'x'), cacheKey('b', 'x'));
  assert.notEqual(cacheKey('a', 'x'), cacheKey('a', 'y'));
  assert.equal(keyOf({ text: 'a', delivery: 'x', id: 'l1' }), cacheKey('a', 'x'));
});

test('raw PCM and WAV bytes both decode to the same samples', () => {
  const s = pcm();
  assert.deepEqual(pcmFrom(Buffer.from(s.buffer)), s);
  assert.equal(pcmFrom(wavBuffer(s)).length, s.length);
});

test('several lines go in one request, with every delivery note in the style', async (t) => {
  if (!(await keysAvailable())) return t.skip('keys.mjs comes from the setup PR');
  await withKey(async () => {
    process.env.GEMINI_API_KEY = fakeKey;
    const calls = [];
    globalThis.fetch = async (url, init) => { calls.push(init); return ok(pcm()); };
    const samples = await speak(lines);
    assert.deepEqual(samples, pcm());
    assert.equal(calls.length, 1);
    assert.equal(calls[0].headers['x-goog-api-key'], fakeKey);
    const part = JSON.parse(calls[0].body).input[0].content[0];
    assert.equal(part.text, 'One.\nTwo.');
    assert.match(part.annotations[0].style, /1\. flat 2\. warm/);
  });
});

test('a model that is out of daily quota hands over to the next model', async (t) => {
  if (!(await keysAvailable())) return t.skip('keys.mjs comes from the setup PR');
  await withKey(async () => {
    process.env.GEMINI_API_KEY = fakeKey;
    const models = [];
    globalThis.fetch = async (url, init) => {
      const model = JSON.parse(init.body).model;
      models.push(model);
      return model === SETTINGS.models[0] ? new Response('limit: 10 requests per day on Free Tier', { status: 429 }) : ok(pcm());
    };
    const logs = [];
    await speak(lines, { log: (s) => logs.push(s) });
    assert.deepEqual(models, SETTINGS.models);
    assert.ok(logs.some((l) => /used .* out of quota/.test(l)));
  });
});

test('every model out of quota stops with a message that says finished lines are saved', async (t) => {
  if (!(await keysAvailable())) return t.skip('keys.mjs comes from the setup PR');
  await withKey(async () => {
    process.env.GEMINI_API_KEY = fakeKey;
    globalThis.fetch = async () => new Response('limit: 10 requests per day on Free Tier', { status: 429 });
    await assert.rejects(speak(lines), (e) => e.code === 'quota' && /saved/.test(e.message) && !e.message.includes(fakeKey));
  });
});

test('a missing key stops with the setup command and no request', async (t) => {
  if (!(await keysAvailable())) return t.skip('keys.mjs comes from the setup PR');
  await withKey(async () => {
    delete process.env.GEMINI_API_KEY;
    let called = false;
    globalThis.fetch = async () => { called = true; return new Response('{}'); };
    await assert.rejects(
      speak(lines),
      (e) => e instanceof VoiceError && e.code === 'no-key' && /setup-key\.mjs" GEMINI_API_KEY/.test(e.message) && /\/factory:setup/.test(e.message),
    );
    assert.equal(called, false);
  });
});

test('a rejected request never carries the key into the error', async (t) => {
  if (!(await keysAvailable())) return t.skip('keys.mjs comes from the setup PR');
  await withKey(async () => {
    process.env.GEMINI_API_KEY = fakeKey;
    globalThis.fetch = async () => new Response('{"error":{"message":"API key not valid"}}', { status: 403 });
    await assert.rejects(speak(lines), (e) => e.code === 'rejected' && !e.message.includes(fakeKey));
  });
});
