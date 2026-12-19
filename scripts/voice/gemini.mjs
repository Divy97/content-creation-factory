// Gemini text to speech, one request per script line, cached on disk by everything that changes the sound.
// Ported from the Gemini path of instagram-post-creator/studio/scripts/voice.mjs. The key comes only from loadKeys().
import { fileURLToPath } from 'node:url';
import { hashOf } from './cache.mjs';
import { decode } from './mix.mjs';

export const SETTINGS = {
  // The free tier allows 10 requests a day for each model, so a quota stop moves on to the next model.
  models: ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'],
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
  return hashOf(settings.models[0], settings.voice, settings.style, text, delivery ?? '');
}

/** Gemini sends a WAV or raw 24 kHz 16-bit PCM. Returns Int16 samples at RATE. */
export function pcmFrom(buf) {
  if (buf.subarray(0, 4).toString() === 'RIFF') return decode(buf);
  const copy = Buffer.from(buf.subarray(0, buf.length - (buf.length % 2)));
  return new Int16Array(copy.buffer, copy.byteOffset, copy.length / 2);
}

/** The style note for one request. A take of several lines carries each line's delivery note. */
function styleFor(lines, settings) {
  if (lines.length === 1) return [settings.style, lines[0].delivery].filter(Boolean).join(' ');
  const notes = lines.map((l, i) => `${i + 1}. ${l.delivery}`).join(' ');
  return `${settings.style} Read the ${lines.length} lines in order, each on its own, with a short pause between them. Delivery by line: ${notes}`;
}

async function request(model, lines, settings, key, log) {
  const body = {
    model,
    input: [{ type: 'user_input', content: [{ type: 'text', text: lines.map((l) => l.text).join('\n'), annotations: [{ type: 'speech_metadata', style: styleFor(lines, settings) }] }] }],
    response_format: { type: 'audio' },
    generation_config: { speech_config: [{ voice: settings.voice }] },
  };
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(ENDPOINT, { method: 'POST', headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const raw = await res.text();
    if (res.ok) {
      const parts = JSON.parse(raw).steps?.flatMap((s) => (s.type === 'model_output' ? s.content ?? [] : [])) ?? [];
      const audio = parts.find((p) => p.type === 'audio' && p.data);
      if (!audio) throw new Error('Gemini returned no audio');
      return Buffer.from(audio.data, 'base64');
    }
    if ([400, 401, 403, 404].includes(res.status)) {
      throw new VoiceError('rejected', `Gemini rejected the request (HTTP ${res.status}): ${clean(raw)}`);
    }
    const last = attempt >= MAX_ATTEMPTS;
    if (res.status === 429) {
      if (/per day/i.test(raw) || last) throw new VoiceError('quota', `Gemini voice quota or rate limit on ${model}: ${clean(raw)}`);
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
 * Speaks lines in one request and returns the audio as Int16 samples at RATE. One request keeps a video inside the
 * free quota and keeps the voice even from line to line. The caller cuts the take into lines.
 * @param {{ text: string, delivery?: string }[]} lines
 */
export async function speak(lines, { log = () => {} } = {}) {
  const key = await geminiKey();
  let quota;
  for (const model of SETTINGS.models) {
    try {
      const samples = pcmFrom(await request(model, lines, SETTINGS, key, log));
      if (!samples.length) throw new Error('Gemini returned empty audio');
      if (quota) log(`  used ${model}, because ${quota}`);
      return samples;
    } catch (e) {
      if (e.code !== 'quota') throw e;
      quota = `${SETTINGS.models[SETTINGS.models.indexOf(model)]} is out of quota`;
      if (model === SETTINGS.models.at(-1)) throw new VoiceError('quota', `${e.message}. Lines already made are saved. Run again later`);
    }
  }
}

/** The cache name of one line, from everything that changes how it sounds. */
export const keyOf = (line) => cacheKey(line.text, line.delivery);
