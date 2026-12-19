// Word times for Hindi and Gujarati voice, from Sarvam speech to text. `hyperframes transcribe` has no reliable Indic timing.
// The REST API takes 30 seconds at most and times a phrase, not a word. So the audio is cut at pauses into pieces under
// MAX_PIECE seconds, each piece goes up on its own, and the words of a phrase are spread over the speech inside it.
// The voice stage's alignScript then pairs these words with the script and snaps their edges to the audio.
//   node align.mjs <wav> <hi-IN|gu-IN|unknown>   prints [{ text, start, end }] as JSON
import { pathToFileURL } from 'node:url';
import { RATE, decode, envelope, ffmpeg, speechClock, speechRuns } from './mix.mjs';
import { call } from './sarvam.mjs';

export const MAX_PIECE = 24;
const PAD = 0.1;
const PAUSE = 0.25;
// How far a word edge may move, in seconds of speech, to sit on a pause.
const SNAP = 0.12;
const INDIC_DIGITS = /[\u0966-\u096F\u0AE6-\u0AEF]/g;
const asciiDigits = (s) => s.replace(INDIC_DIGITS, (d) => String((d.codePointAt(0) & 0x7f) - 0x66));
// A word is as long as it is spoken, and the vowel signs (marks) are syllables. Two for the breath around it.
const weightOf = (w) => [...w.normalize('NFC')].filter((c) => /[\p{L}\p{M}\p{N}]/u.test(c)).length + 2;

/** Cuts a run longer than `max` seconds at the quietest frame near each limit. */
function splitRun([a, b], env, max) {
  const out = [];
  while (b - a > max) {
    const lo = Math.round((a + max - 6) * 100), hi = Math.round((a + max) * 100);
    let best = lo;
    for (let f = lo; f <= hi; f++) if (env[f] < env[best]) best = f;
    out.push([a, (best + 0.5) / 100]);
    a = (best + 0.5) / 100;
  }
  return [...out, [a, b]];
}

/** Stretches of the audio to send, as [from, to] seconds. Each holds whole pauses-to-pauses speech and is under `max`. */
export function planPieces(x, { max = MAX_PIECE } = {}) {
  const seconds = x.length / RATE;
  const env = envelope(x);
  const runs = speechRuns(x, { bridge: PAUSE }).flatMap((r) => splitRun(r, env, max));
  const groups = [];
  for (const run of runs) {
    const open = groups.at(-1);
    if (open && run[1] - open[0] <= max) open[1] = run[1];
    else groups.push([run[0], run[1]]);
  }
  return groups.map(([a, b], i) => [
    Math.max(0, i ? (groups[i - 1][1] + a) / 2 : a - PAD),
    Math.min(seconds, i + 1 < groups.length ? (b + groups[i + 1][0]) / 2 : b + PAD),
  ]);
}

/**
 * Words with times from phrases with times. `chunks` are { text, start, end } in seconds from the piece start.
 * `runs` are the speech stretches of the piece. A phrase is spread over its speech, not over its pauses, and a word
 * edge that falls near a pause moves onto it, because a pause inside a phrase is where one word ends and the next starts.
 */
export function wordsFromChunks(chunks, runs, offset = 0) {
  const clock = runs.length ? speechClock(runs) : null;
  let total = 0;
  const edges = runs.slice(0, -1).map(([a, b]) => (total += b - a));
  const out = [];
  for (const { text, start, end } of chunks) {
    const words = asciiDigits(text).split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
    if (!words.length) continue;
    const from = clock ? clock.at(start) : start, to = clock ? clock.at(end) : end;
    const speech = clock && to > from;
    const [a, b] = speech ? [from, to] : [start, Math.max(end, start + 0.05 * words.length)];
    const weight = words.reduce((n, w) => n + weightOf(w), 0);
    let acc = 0;
    const bounds = [a, ...words.slice(0, -1).map((w) => {
      acc += weightOf(w);
      const t = a + ((b - a) * acc) / weight;
      const edge = speech ? edges.find((e) => Math.abs(e - t) <= SNAP && e > a && e < b) : undefined;
      return edge ?? t;
    }), b];
    words.forEach((w, i) => {
      const [x, y] = [Math.max(bounds[i], bounds[i - 1] ?? a), Math.max(bounds[i + 1], bounds[i])];
      const wall = speech ? [clock.inverse(x, 'start'), clock.inverse(y, 'end')] : [x, y];
      out.push({ text: w, start: offset + wall[0], end: offset + Math.max(wall[1], wall[0]) });
    });
  }
  return out;
}

/** The chunks of one reply. An older model sends no timestamps, so the whole piece is one phrase. */
export function chunksOf(reply, seconds) {
  const t = reply.timestamps;
  const n = t?.words?.length;
  if (n && t.start_time_seconds?.length === n && t.end_time_seconds?.length === n) {
    return t.words.map((text, i) => ({ text, start: Number(t.start_time_seconds[i]), end: Number(t.end_time_seconds[i]) }));
  }
  return reply.transcript ? [{ text: reply.transcript, start: 0, end: seconds }] : [];
}

const wav16k = (samples) => ffmpeg(['-f', 's16le', '-ar', String(RATE), '-ac', '1', '-i', 'pipe:0', '-ar', '16000', '-f', 'wav', 'pipe:1'], { input: Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength) }).stdout;

/**
 * What Sarvam hears in a file, as [{ text, start, end }] in seconds, with word times that follow the speech.
 * @param {string} file any audio ffmpeg reads
 * @param {{ language?: string, log?: (s: string) => void }} [opts] language is `hi-IN`, `gu-IN` or `unknown`
 */
export async function transcribeFile(file, { language = 'unknown', log = () => {} } = {}) {
  const x = decode(file);
  const heard = [];
  for (const [from, to] of planPieces(x)) {
    const piece = x.subarray(Math.round(from * RATE), Math.round(to * RATE));
    const form = new FormData();
    form.set('file', new Blob([wav16k(piece)], { type: 'audio/wav' }), 'piece.wav');
    form.set('language_code', language);
    form.set('with_timestamps', 'true');
    const reply = await call('/speech-to-text', form, { log });
    heard.push(...wordsFromChunks(chunksOf(reply, piece.length / RATE), speechRuns(piece), from));
  }
  if (!heard.length) throw new Error('Sarvam speech to text heard no words in the voice track');
  return heard.map((h) => ({ ...h, start: Math.round(h.start * 1000) / 1000, end: Math.round(h.end * 1000) / 1000 }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, language] = process.argv.slice(2);
  try {
    process.stdout.write(JSON.stringify(await transcribeFile(file, { language, log: (s) => process.stderr.write(`${s}\n`) })));
  } catch (e) {
    // One line the parent can read back. A message never holds the key (see call() in sarvam.mjs).
    process.stderr.write(`${JSON.stringify({ code: e.code, message: e.message })}\n`);
    process.exit(1);
  }
}
