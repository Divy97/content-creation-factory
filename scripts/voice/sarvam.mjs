// Sarvam Bulbul text to speech for Hindi and Gujarati. Ported from the Sarvam path of
// instagram-post-creator/studio/scripts/voice.mjs. The key comes only from loadKeys().
// It fills the voice provider interface the voice stage expects: keyOf, speak and transcribe.
// The language is read from the script of the text (Devanagari is Hindi, Gujarati script is Gujarati), because the
// interface passes the stage no language.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadKeys } from '../keys.mjs';
import { hashOf } from './cache.mjs';
import { VoiceError } from './gemini.mjs';
import { RATE, decode } from './mix.mjs';

export const SETTINGS = {
  model: 'bulbul:v3',
  // Sarvam's own picks for these languages (docs: recommended speakers by language).
  speakers: { 'hi-IN': 'shubh', 'gu-IN': 'ratan', 'en-IN': 'shubh' },
  // The one per-request lever Sarvam has. A line's delivery note moves it a little (see paceFor).
  pace: 1.15,
  // Silence between lines of one take, long enough for splitTake to find the cut.
  gapSeconds: 0.7,
};
// Tests point this at a stand-in. A real run never sets it.
const base = () => (process.env.SARVAM_API_URL || 'https://api.sarvam.ai').replace(/\/$/, '');
export const RETRY = { attempts: 3, waitMs: 5000 };

const SCRIPTS = [['hi-IN', /[\u0900-\u097F]/g], ['gu-IN', /[\u0A80-\u0AFF]/g]];
const FALLBACK_LANGUAGE = 'hi-IN';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** `hi-IN` or `gu-IN` from the script the text is written in, or null when it holds neither. */
export function languageOf(text) {
  let best = null, most = 0;
  // FACTORY_VOICE=sarvam speaks English in Indian English when the free Gemini voice quota is used up.
  if (process.env.FACTORY_VOICE === 'sarvam' && !/[\u0900-\u097F\u0A80-\u0AFF]/.test(text)) return 'en-IN';
  for (const [code, re] of SCRIPTS) {
    const n = (text.match(re) ?? []).length;
    if (n > most) { best = code; most = n; }
  }
  return best;
}

const groupDigits = (d) => d.replace(/\B(?=(\d{3})+$)/g, ',');
/** What is sent to Sarvam. It reads a number of more than four digits as one number only when it has commas. */
export const spokenText = (text) => text.replace(/<[^>]+>/g, ' ').replace(/\*/g, '').replace(/\b\d{5,}\b/g, groupDigits).replace(/\s+/g, ' ').trim();

/** The delivery note's tempo words become a pace. */
export function paceFor(delivery, base = SETTINGS.pace) {
  const d = (delivery || '').toLowerCase();
  const k = /\b(slow|slower|unhurried|weight|weighty|measured|deliberate|land it)\b/.test(d) ? 0.92 : /\b(quick|quicker|brisk|fast|punchy|rapid|light)\b/.test(d) ? 1.05 : 1;
  return Math.min(2, Math.max(0.5, Math.round(base * k * 100) / 100));
}

/** The cache name of one line. It changes when anything that changes the sound changes. */
export function keyOf(line) {
  const language = languageOf(line.text) ?? FALLBACK_LANGUAGE;
  return hashOf('sarvam', SETTINGS.model, SETTINGS.speakers[language], language, paceFor(line.delivery), spokenText(line.text));
}

const setupCommand = () => `node "${fileURLToPath(new URL('../setup-key.mjs', import.meta.url))}" SARVAM_API_KEY`;

export function sarvamKey() {
  const key = loadKeys().SARVAM_API_KEY;
  if (!key) throw new VoiceError('no-key', `SARVAM_API_KEY is missing, and Hindi and Gujarati voice need it. Run /factory:setup, or in your own terminal: ${setupCommand()}`);
  return key.value;
}

/**
 * One Sarvam request, with retries. `body` is an object (sent as JSON) or a FormData. Returns the parsed reply.
 * A failure says what to do and never holds the key.
 */
export async function call(path, body, { log = () => {} } = {}) {
  const key = sarvamKey();
  const clean = (s) => String(s).split(key).join('***').replace(/\s+/g, ' ').slice(0, 300);
  const message = (raw) => { try { const e = JSON.parse(raw).error; return typeof e === 'string' ? e : (e?.message ?? raw); } catch { return raw; } };
  const init = { method: 'POST', headers: { 'api-subscription-key': key, ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }) }, body: body instanceof FormData ? body : JSON.stringify(body) };
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${base()}${path}`, init);
    const raw = await res.text();
    if (res.ok) return JSON.parse(raw);
    const said = clean(message(raw));
    if (res.status === 401 || res.status === 403) throw new VoiceError('rejected', `Sarvam rejected the key (HTTP ${res.status}): ${said}. Check it with: ${setupCommand()}`);
    if (res.status === 400 || res.status === 422) throw new VoiceError('rejected', `Sarvam rejected the request (HTTP ${res.status}): ${said}`);
    if (res.status === 402 || (res.status === 429 && /quota|credit|insufficient/i.test(raw))) throw new VoiceError('quota', `Sarvam credits are used up (HTTP ${res.status}): ${said}. Lines already made are saved. Add credits and run again`);
    if (attempt >= RETRY.attempts) throw res.status === 429 ? new VoiceError('quota', `Sarvam rate limit: ${said}. Lines already made are saved. Run again in a minute`) : new Error(`Sarvam HTTP ${res.status}: ${said}`);
    const wait = (res.status === 429 ? RETRY.waitMs : RETRY.waitMs / 3) * attempt;
    if (res.status === 429) log(`  sarvam rate limit, waiting ${Math.ceil(wait / 1000)}s`);
    await sleep(wait);
  }
}

/** One line to samples at RATE. A long text comes back as several chunks, in order. */
async function speakLine(line, log) {
  const language = languageOf(line.text) ?? FALLBACK_LANGUAGE;
  const reply = await call('/text-to-speech', {
    text: spokenText(line.text),
    language_code: language,
    model: SETTINGS.model,
    speaker: SETTINGS.speakers[language],
    pace: paceFor(line.delivery),
    speech_sample_rate: RATE,
    output_audio_codec: 'wav',
  }, { log });
  if (!reply.audios?.length) throw new Error('Sarvam returned no audio');
  const chunks = reply.audios.map((a) => decode(Buffer.from(a, 'base64')));
  const out = new Int16Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  if (!out.length) throw new Error('Sarvam returned empty audio');
  return out;
}

/**
 * Speaks the lines and returns the audio as Int16 samples at RATE. Sarvam has no daily quota like the free Gemini
 * tier, so each line is its own request, laid one after another with a pause the voice stage cuts apart.
 * @param {{ id?: string, text: string, delivery?: string }[]} lines
 */
export async function speak(lines, { log = () => {} } = {}) {
  if (!languageOf(lines.map((l) => l.text).join(' '))) {
    throw new VoiceError('language', `Sarvam voice speaks Hindi and Gujarati, and ${lines.map((l) => l.id).join(', ')} has text in neither. Translate the script first`);
  }
  sarvamKey();
  const gap = new Int16Array(Math.round(SETTINGS.gapSeconds * RATE));
  const parts = [];
  for (const line of lines) {
    log(`  sarvam ${line.id ?? ''}`.trimEnd());
    if (parts.length) parts.push(gap);
    parts.push(await speakLine(line, log));
  }
  const out = new Int16Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

const ALIGN = fileURLToPath(new URL('./align.mjs', import.meta.url));

/**
 * What Sarvam speech to text hears in a file, as [{ text, start, end }]. The voice stage needs the answer at once,
 * so the request runs in a child process (voice/align.mjs) that this call waits for. `words` are the script words,
 * used only to tell which language to listen for.
 */
export function transcribe(file, words) {
  sarvamKey();
  const language = languageOf(words.join(' ')) ?? 'unknown';
  const r = spawnSync(process.execPath, [ALIGN, file, language], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status === 0) return JSON.parse(r.stdout);
  let failure;
  try { failure = JSON.parse(r.stderr.trim().split('\n').pop()); } catch { /* not ours */ }
  if (failure?.code) throw new VoiceError(failure.code, failure.message);
  throw new Error(`Sarvam speech to text failed: ${String(r.stderr || r.error?.message).trim().slice(-300)}`);
}
