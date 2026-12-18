// The voice for FACTORY_FAKE=1: a tone per word, with the exact time of every word known, so the pipeline runs
// offline and the timing code can be checked against the truth.
import { createHash } from 'node:crypto';
import { hashOf, readClip, writeClip } from './cache.mjs';
import { RATE } from './mix.mjs';
import { tokensOf } from './timing.mjs';

const GAP = 0.04;
const PAUSE = 0.18;

/** @returns {{ samples: Int16Array, words: { w: string, s: number, e: number }[] }} words are in seconds from the clip start */
export function fakeLine(text) {
  const words = [];
  const parts = [];
  let t = 0.05;
  for (const w of tokensOf(text)) {
    const dur = 0.09 + 0.045 * w.replace(/[^\p{L}\p{N}]/gu, '').length;
    words.push({ w, s: t, e: t + dur });
    const pitch = 110 + (createHash('md5').update(w.toLowerCase()).digest()[0] % 70);
    parts.push({ s: t, e: t + dur, pitch });
    t += dur + (/[.,;:!?]$/.test(w) ? PAUSE : GAP);
  }
  const samples = new Int16Array(Math.ceil((t + 0.05) * RATE));
  for (const { s, e, pitch } of parts) {
    const from = Math.round(s * RATE), to = Math.round(e * RATE);
    for (let i = from; i < to; i++) {
      const x = (i - from) / (to - from);
      const env = Math.sin(Math.PI * x) ** 0.5;
      const ph = (2 * Math.PI * pitch * i) / RATE;
      samples[i] = Math.round(9000 * env * (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.25 * Math.sin(3 * ph)));
    }
  }
  return { samples, words };
}

/** The same contract as gemini.synthLine, with the same cache. The words are cheap to make again, so only the audio is cached. */
export async function fakeSynthLine({ text, delivery, cacheDir, fresh = false }) {
  const key = hashOf('fake', text, delivery ?? '');
  const made = fakeLine(text);
  const hit = fresh ? null : readClip(cacheDir, key);
  if (!hit) writeClip(cacheDir, key, made.samples);
  return { samples: hit ?? made.samples, words: made.words, cached: Boolean(hit) };
}
