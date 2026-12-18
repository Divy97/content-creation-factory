import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { VoiceError, cacheKey, pcmFrom, synthLine } from '../../scripts/voice/gemini.mjs';
import { wavBuffer } from '../../scripts/voice/mix.mjs';

const pcm = (n = 2400) => Int16Array.from({ length: n }, (_, i) => Math.round(8000 * Math.sin(i / 8)));
const reply = (samples) => ({ steps: [{ type: 'model_output', content: [{ type: 'audio', data: Buffer.from(samples.buffer).toString('base64') }] }] });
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

test('the cache key changes with the text and the delivery, and with nothing else', () => {
  assert.equal(cacheKey('a', 'x'), cacheKey('a', 'x'));
  assert.notEqual(cacheKey('a', 'x'), cacheKey('b', 'x'));
  assert.notEqual(cacheKey('a', 'x'), cacheKey('a', 'y'));
});

test('raw PCM and WAV bytes both decode to the same samples', () => {
  const s = pcm();
  assert.deepEqual(pcmFrom(Buffer.from(s.buffer)), s);
  assert.equal(pcmFrom(wavBuffer(s)).length, s.length);
});

test('a cached line is read back without any request', async (t) => {
  if (!(await keysAvailable())) return t.skip('keys.mjs comes from the setup PR');
  await withKey(async () => {
    process.env.GEMINI_API_KEY = fakeKey;
    const calls = [];
    globalThis.fetch = async (url, init) => { calls.push(init); return new Response(JSON.stringify(reply(pcm())), { status: 200 }); };
    const cacheDir = mkdtempSync(join(tmpdir(), 'factory-cache-'));
    const first = await synthLine({ text: 'Hello there.', delivery: 'calm', cacheDir });
    const second = await synthLine({ text: 'Hello there.', delivery: 'calm', cacheDir });
    const third = await synthLine({ text: 'Hello there.', delivery: 'calm', cacheDir, fresh: true });
    assert.deepEqual([first.cached, second.cached, third.cached], [false, true, false]);
    assert.equal(calls.length, 2);
    assert.deepEqual(second.samples, first.samples);
    assert.equal(calls[0].headers['x-goog-api-key'], fakeKey);
  });
});

test('a missing key stops with the setup command and no request', async (t) => {
  if (!(await keysAvailable())) return t.skip('keys.mjs comes from the setup PR');
  await withKey(async () => {
    delete process.env.GEMINI_API_KEY;
    let called = false;
    globalThis.fetch = async () => { called = true; return new Response('{}'); };
    await assert.rejects(
      synthLine({ text: 'Hi.', cacheDir: mkdtempSync(join(tmpdir(), 'factory-cache-')) }),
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
    await assert.rejects(
      synthLine({ text: 'Hi.', cacheDir: mkdtempSync(join(tmpdir(), 'factory-cache-')) }),
      (e) => e.code === 'rejected' && !e.message.includes(fakeKey),
    );
  });
});

test('a daily quota stops at once and says finished lines are saved', async (t) => {
  if (!(await keysAvailable())) return t.skip('keys.mjs comes from the setup PR');
  await withKey(async () => {
    process.env.GEMINI_API_KEY = fakeKey;
    globalThis.fetch = async () => new Response('Quota exceeded: requests per day', { status: 429 });
    await assert.rejects(synthLine({ text: 'Hi.', cacheDir: mkdtempSync(join(tmpdir(), 'factory-cache-')) }), (e) => e.code === 'quota' && /saved/.test(e.message));
  });
});
