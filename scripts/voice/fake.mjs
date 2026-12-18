// The voice for FACTORY_FAKE=1: a tone per word, with the exact time of every word known, so the pipeline runs
// offline and the timing code can be checked against the truth.
import { createHash } from 'node:crypto';
import { hashOf } from './cache.mjs';
import { RATE, decode, speechRuns } from './mix.mjs';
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

/** Same contract as gemini.speak: all the lines in one take, a pause between lines. */
export async function speak(lines) {
  const parts = lines.map((l) => fakeLine(l.text).samples);
  const gap = Math.round(0.5 * RATE);
  const out = new Int16Array(parts.reduce((n, p) => n + p.length + gap, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length + gap; }
  return out;
}

export const keyOf = (line) => hashOf('fake', line.text, line.delivery ?? '');

/** The fake voice makes one burst per word, so the words are the bursts, in order. `words` are the script words. */
export function transcribe(file, words) {
  const runs = speechRuns(decode(file), { bridge: 0.02, min: 0.02 });
  if (runs.length !== words.length) throw new Error(`the fake voice has ${runs.length} bursts for ${words.length} words`);
  return runs.map(([start, end], i) => ({ text: words[i], start, end }));
}
