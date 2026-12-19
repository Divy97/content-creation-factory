import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { MAX_PIECE, chunksOf, planPieces, transcribeFile, wordsFromChunks } from '../../scripts/voice/align.mjs';
import { fakeLine } from '../../scripts/voice/fake.mjs';
import { RATE, speechRuns, wavBuffer } from '../../scripts/voice/mix.mjs';
import { alignScript, tokensOf } from '../../scripts/voice/timing.mjs';
import { tmp, withCleanEnv } from '../helpers.mjs';

const read = (rel) => JSON.parse(readFileSync(new URL(`../fixtures/lang/${rel}`, import.meta.url), 'utf8'));
const hindi = read('hi.script.json');
const recorded = read('stt-hi.json');

/** Lines laid on one timeline with a pause between them. Returns the samples and the true start of every word. */
function timeline(texts, { lead = 0.3, gap = 0.5 } = {}) {
  const parts = [new Int16Array(Math.round(lead * RATE))];
  const truth = [];
  let t = lead;
  texts.forEach((text, i) => {
    const { samples, words } = fakeLine(text);
    truth.push(words.map((w) => ({ w: w.w, s: t + w.s, e: t + w.e })));
    parts.push(samples, new Int16Array(Math.round(gap * RATE)));
    t += samples.length / RATE + gap;
  });
  const out = new Int16Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return { samples: out, truth };
}

async function withStt(reply, fn) {
  const seen = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    seen.push({ url: String(url), key: init.headers['api-subscription-key'], form: init.body });
    const r = typeof reply === 'function' ? reply(seen.length) : reply;
    return new Response(JSON.stringify(r), { status: 200 });
  };
  try { return await withCleanEnv({ SARVAM_API_KEY: 'test-key' }, () => fn(seen)); } finally { globalThis.fetch = real; }
}

test('five words of a recorded Hindi reply land where the voice said them, within 150 ms', async () => {
  const lines = hindi.lines.slice(0, 2);
  const { samples, truth } = timeline(lines.map((l) => l.text));
  const file = join(tmp(), 'hi.wav');
  writeFileSync(file, wavBuffer(samples));
  // The recorded reply is for the piece the service gets, which starts 0.1 s before the first word (0.35 s).
  assert.ok(Math.abs(planPieces(samples)[0][0] - 0.25) < 0.02);
  const heard = await withStt(recorded, (seen) => transcribeFile(file, { language: 'hi-IN' }).then((h) => { assert.equal(seen.length, 1); return h; }));
  assert.equal(heard.length, truth.flat().length);
  const aligned = alignScript({ lines: lines.map((l) => ({ text: l.text })), heard, runs: speechRuns(samples) });
  const flat = truth.flat();
  const words = aligned.flatMap((a) => a.words);
  // संसद, 543, सीटें, 1971, कानून
  for (const i of [0, 2, 3, 6, 11]) {
    assert.ok(Math.abs(words[i].s - flat[i].s) <= 0.15, `"${words[i].w}" starts ${words[i].s}, the voice said it at ${flat[i].s.toFixed(3)}`);
    assert.ok(Math.abs(words[i].e - flat[i].e) <= 0.15, `"${words[i].w}" ends ${words[i].e}, the voice ended it at ${flat[i].e.toFixed(3)}`);
  }
  assert.ok(aligned.every((a) => a.match === 1));
});

test('the request carries the key, the language, and asks for timestamps', async () => {
  const { samples } = timeline([hindi.lines[0].text]);
  const file = join(tmp(), 'one.wav');
  writeFileSync(file, wavBuffer(samples));
  await withStt({ transcript: 'x', timestamps: null }, async (seen) => {
    await transcribeFile(file, { language: 'gu-IN' });
    assert.equal(seen[0].url, 'https://api.sarvam.ai/speech-to-text');
    assert.equal(seen[0].key, 'test-key');
    assert.equal(seen[0].form.get('language_code'), 'gu-IN');
    assert.equal(seen[0].form.get('with_timestamps'), 'true');
    assert.equal(seen[0].form.get('file').type, 'audio/wav');
  });
});

test('audio over the 30 second limit goes up in pieces cut at pauses, and times are shifted back', async () => {
  const texts = hindi.lines.map((l) => l.text);
  const { samples, truth } = timeline([...texts, ...texts]);
  assert.ok(samples.length / RATE > 50, 'the fixture must be longer than one request can take');
  const pieces = planPieces(samples);
  assert.ok(pieces.length >= 3, `${pieces.length} pieces`);
  const runs = speechRuns(samples, { bridge: 0.25 });
  pieces.forEach(([a, b], i) => {
    assert.ok(b - a <= MAX_PIECE + 0.3, `piece ${i} lasts ${b - a} s`);
    assert.ok(!runs.some(([s, e]) => s < a - 1e-6 && e > a + 1e-6), `piece ${i} starts inside speech`);
    if (i) assert.ok(a >= pieces[i - 1][1] - 1e-6);
  });
  // Answers each piece with its own words, as the real service would: one phrase per line.
  const flat = truth.flat();
  const file = join(tmp(), 'long.wav');
  writeFileSync(file, wavBuffer(samples));
  const heard = await withStt((n) => {
    const [a, b] = pieces[n - 1];
    const inside = truth.filter((line) => line[0].s >= a && line.at(-1).e <= b);
    return {
      transcript: inside.map((l) => l.map((w) => w.w).join(' ')).join(' '),
      timestamps: { words: inside.map((l) => l.map((w) => w.w).join(' ')), start_time_seconds: inside.map((l) => l[0].s - a), end_time_seconds: inside.map((l) => l.at(-1).e - a) },
    };
  }, async (seen) => { const h = await transcribeFile(file, { language: 'hi-IN' }); assert.equal(seen.length, pieces.length); return h; });
  assert.equal(heard.length, flat.length);
  heard.forEach((h, i) => assert.ok(Math.abs(h.start - flat[i].s) < 0.3 && h.start <= h.end, `word ${i} "${h.text}" at ${h.start}, expected about ${flat[i].s.toFixed(2)}`));
  assert.ok(heard.every((h, i) => !i || h.start >= heard[i - 1].start));
});

test('a reply without timestamps becomes one phrase over the speech of the piece', () => {
  assert.deepEqual(chunksOf({ transcript: 'एक दो तीन', timestamps: null }, 2), [{ text: 'एक दो तीन', start: 0, end: 2 }]);
  assert.deepEqual(chunksOf({ transcript: '', timestamps: null }, 2), []);
  const words = wordsFromChunks([{ text: 'एक दो तीन', start: 0, end: 2 }], [[0.4, 1.8]], 10);
  assert.equal(words.length, 3);
  assert.ok(words[0].start >= 10.4 - 1e-9 && words[2].end <= 11.8 + 1e-9, JSON.stringify(words));
});

test('a phrase is spread over its speech, so a pause inside it takes no word time', () => {
  // speech 0 to 1 and 2 to 3, a one second pause between; four equal words
  const words = wordsFromChunks([{ text: 'अब कब सब रब', start: 0, end: 3 }], [[0, 1], [2, 3]]);
  assert.deepEqual(words.map((w) => [w.start, w.end].map((n) => Math.round(n * 10) / 10)), [[0, 0.5], [0.5, 1], [2, 2.5], [2.5, 3]]);
});

test('a word edge that falls near a pause moves onto it', () => {
  // Spread by length alone the edge would sit 0.05 s before the pause, and the second word would start inside the first run.
  const words = wordsFromChunks([{ text: 'कखग कखगघ', start: 0, end: 2.6 }], [[0, 1], [1.5, 2.6]]);
  assert.deepEqual(words.map((w) => [w.start, w.end].map((n) => Math.round(n * 100) / 100)), [[0, 1], [1.5, 2.6]]);
});

test('Devanagari and Gujarati digits in the transcript become the digits the script uses', () => {
  const words = wordsFromChunks([{ text: 'संसद में ५४३ सीटें ૧૯૭૧', start: 0, end: 2 }], []);
  assert.deepEqual(words.map((w) => w.text), ['संसद', 'में', '543', 'सीटें', '1971']);
});

test('a reply that heard nothing fails with a plain message', async () => {
  const file = join(tmp(), 'q.wav');
  writeFileSync(file, wavBuffer(timeline(['नमस्ते दुनिया']).samples));
  await withStt({ transcript: '', timestamps: null }, async () => {
    await assert.rejects(transcribeFile(file, { language: 'hi-IN' }), /heard no words/);
  });
});

test('tokens: the fixture script words are what the recorded reply says', () => {
  assert.equal(recorded.transcript, hindi.lines.slice(0, 2).flatMap((l) => tokensOf(l.text)).join(' '));
});
