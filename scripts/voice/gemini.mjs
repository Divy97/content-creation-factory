// Gemini text to speech, one request per script line, cached on disk by everything that changes the sound.
// Ported from the Gemini path of instagram-post-creator/studio/scripts/voice.mjs. The key comes only from loadKeys().
import { fileURLToPath } from 'node:url';
import { hashOf, readClip, writeClip } from './cache.mjs';
import { decode } from './mix.mjs';

export const SETTINGS = {
  model: 'gemini-3.8-flash-tts',
  voice: 'Sadachbia',
  style: 'Brisk, bright, curious explainer, lively and punchy without sounding breathless. Say the transcript exactly as written.',
};
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const MAX_ATTEMPTS = 4;
const MAX_WAIT_SECONDS = 90;

/** A failure the user can act on. `code` is one of no-key, rejected, quota. */
export class VoiceError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const setupCommand = () => `node "${fileURLToPath(new URL('../setup-key.mjs', import.meta.url))}" GEMINI_API_KEY`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (s) => String(s).replace(/\s+/g, ' ').slice(0, 300);

async function geminiKey() {
  const { loadKeys } = await import('../keys.mjs');
  const key = loadKeys().GEMINI_API_KEY;
  if (!key) throw new VoiceError('no-key', `GEMINI_API_KEY is missing, and English voice needs it. Run /factory:setup, or in your own terminal: ${setupCommand()}`);
  return key.value;
}

/** The cache name of one line. It changes when anything that changes the sound changes. */
export function cacheKey(text, delivery, settings = SETTINGS) {
  return hashOf(settings.model, settings.voice, settings.style, text, delivery ?? '');
}

/** Gemini sends a WAV or raw 24 kHz 16-bit PCM. Returns Int16 samples at RATE. */
export function pcmFrom(buf) {
  if (buf.subarray(0, 4).toString() === 'RIFF') return decode(buf);
  const copy = Buffer.from(buf.subarray(0, buf.length - (buf.length % 2)));
  return new Int16Array(copy.buffer, copy.byteOffset, copy.length / 2);
}

async function request(text, delivery, settings, key, log) {
  const style = [settings.style, delivery].filter(Boolean).join(' ');
  const body = {
    model: settings.model,
    input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style }] }] }],
    response_format: { type: 'audio' },
    generation_config: { speech_config: [{ voice: settings.voice }] },
  };
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(ENDPOINT, { method: 'POST', headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const raw = await res.text();
    if (res.ok) {
      const parts = JSON.parse(raw).steps?.flatMap((s) => (s.type === 'model_output' ? s.content ?? [] : [])) ?? [];
      const audio = parts.find((p) => p.type === 'audio' && p.data);
      if (!audio) throw new Error('Gemini returned no audio for a line');
      return Buffer.from(audio.data, 'base64');
    }
    if ([400, 401, 403, 404].includes(res.status)) {
      throw new VoiceError('rejected', `Gemini rejected the request (HTTP ${res.status}): ${clean(raw)}`);
    }
    const last = attempt >= MAX_ATTEMPTS;
    if (res.status === 429) {
      if (/requests per day/i.test(raw) || last) throw new VoiceError('quota', `Gemini voice quota or rate limit: ${clean(raw)}. Lines already made are saved, run again later`);
      const said = Number(raw.match(/retry in (\d+(?:\.\d+)?)s/i)?.[1]) || Number(res.headers.get('retry-after')) || 20;
      const wait = Math.min(MAX_WAIT_SECONDS, Math.ceil(said) + 1);
      log(`  gemini rate limit, waiting ${wait}s`);
      await sleep(wait * 1000);
    } else {
      if (last) throw new Error(`Gemini HTTP ${res.status}: ${clean(raw)}`);
      await sleep(1500 * attempt);
    }
  }
}

/**
 * One line of speech as Int16 samples at RATE.
 * @param {{ text: string, delivery?: string, cacheDir: string, fresh?: boolean, log?: (s: string) => void }} o
 *   `fresh` ignores the cache and makes a new take, for a line the ASR check rejected.
 * @returns {Promise<{ samples: Int16Array, cached: boolean }>}
 */
export async function synthLine({ text, delivery, cacheDir, fresh = false, log = () => {} }) {
  const hit = fresh ? null : readClip(cacheDir, cacheKey(text, delivery));
  if (hit) return { samples: hit, cached: true };
  const key = await geminiKey();
  const samples = pcmFrom(await request(text, delivery, SETTINGS, key, log));
  if (!samples.length) throw new Error('Gemini returned empty audio for a line');
  writeClip(cacheDir, cacheKey(text, delivery), samples);
  return { samples, cached: false };
}
