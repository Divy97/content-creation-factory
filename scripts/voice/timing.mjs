// Word times for a script. The words are always the script's own, in order, inside their line.
// Recogniser words only say which stretch of audio each script word sits in. Their times are then moved onto the
// speech in the waveform, because a recogniser spreads a word over the pause next to it.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractNumbers } from '../gates/numbers.mjs';
import { speechClock } from './mix.mjs';

// The pin of scripts/versions.mjs. Kept here so this module has no dependency on the setup PR.
const HYPERFRAMES = 'hyperframes@0.10.49';

export const MATCH_MIN = 0.85;
const KEEP = 0.6;
const JOIN = 0.8;

export const tokensOf = (text) => text.split(/\s+/).filter(Boolean);
const norm = (w) => w.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '');
const weightOf = (w) => norm(w).length + 2;

function levenshtein(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/** How alike two units sound on paper, 0 to 1. Numbers must be equal. Short words must be equal. */
export function similarity(a, b, floor = KEEP) {
  if (a === b) return 1;
  if (/^\d/.test(a) || /^\d/.test(b) || Math.max(a.length, b.length) < 4) return 0;
  const s = 1 - levenshtein(a, b) / Math.max(a.length, b.length);
  return s >= floor ? s : 0;
}

/** Tokens grouped into units. A run of number words or digits is one unit keyed by its value, so "five forty-three" meets "543". */
const SCALE_WORDS = Object.fromEntries([
  ...['lakh', 'lakhs', 'लाख', 'લાખ'].map((w) => [w, 1e5]),
  ...['crore', 'crores', 'करोड', 'करोड़', 'કરોડ'].map((w) => [w, 1e7]),
].map(([w, v]) => [norm(w), v]));

const PERCENT_WORDS = new Set(['percent', ...['प्रतिशत', 'फीसदी', 'फ़ीसदी', 'ટકા', 'ટકાવારી'].map(norm)]);

function unitsOf(tokens) {
  const starts = [];
  let text = '';
  for (const t of tokens) { starts.push(text.length); text += (text ? ' ' : '') + t; }
  starts.forEach((_, i) => { starts[i] = tokens.slice(0, i).join(' ').length + (i ? 1 : 0); });
  const spans = extractNumbers(text, { splitBig: true }); // a day ("March twenty five") is a number too: the recogniser writes "25"
  const units = [];
  let i = 0;
  while (i < tokens.length) {
    const end = starts[i] + tokens[i].length;
    const inside = spans.filter((n) => n.start >= starts[i] && n.start < end);
    // One recognised token can hold two numbers ("177-65"); the script says them as two words.
    if (inside.length > 1 && inside.every((n) => n.end <= end)) {
      for (const n of inside) units.push({ from: i, to: i, key: String(n.value) });
      i++;
      continue;
    }
    const span = inside[0];
    if (span) {
      let j = i;
      while (j + 1 < tokens.length && starts[j + 1] < span.end) j++;
      units.push({ from: i, to: j, key: String(span.value) });
      i = j + 1;
    } else {
      units.push({ from: i, to: i, key: norm(tokens[i]) });
      i++;
    }
  }
  // A number and its percent sign are one thing however it is written: "50%", "50 percent", "fifty per cent".
  const merged = [];
  for (let k = 0; k < units.length; k++) {
    const u = units[k], prev = merged.at(-1);
    const isNum = prev && /^\d/.test(prev.key);
    if (isNum && PERCENT_WORDS.has(u.key)) prev.to = u.to;
    // "26 लाख" in the script and "26,00,000" from the recogniser are the same number.
    else if (isNum && SCALE_WORDS[u.key] && /^\d+$/.test(prev.key)) { prev.key = String(Number(prev.key) * SCALE_WORDS[u.key]); prev.to = u.to; }
    else if (isNum && u.key === 'per' && units[k + 1]?.key === 'cent') { prev.to = units[k + 1].to; k++; }
    else merged.push({ ...u });
  }
  return merged.filter((u) => u.key !== '');
}

/** Best in-order pairing of script units with recognised units. Handles a word split in two, or two words run into one. */
function pair(script, heard) {
  const n = script.length, m = heard.length;
  const size = (u) => u.to - u.from + 1;
  const best = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  const move = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
  const joined = (a, b) => ({ key: a.key + b.key });
  for (let i = n; i >= 0; i--) {
    for (let j = m; j >= 0; j--) {
      if (i === n || j === m) continue;
      let v = best[i + 1][j], mv = 1;
      if (best[i][j + 1] > v) { v = best[i][j + 1]; mv = 2; }
      const s = similarity(script[i].key, heard[j].key);
      if (s && best[i + 1][j + 1] + s * size(script[i]) > v) { v = best[i + 1][j + 1] + s * size(script[i]); mv = 3; }
      if (i + 1 < n) {
        const s2 = similarity(joined(script[i], script[i + 1]).key, heard[j].key, JOIN);
        const w = s2 * (size(script[i]) + size(script[i + 1]));
        if (s2 && best[i + 2][j + 1] + w > v) { v = best[i + 2][j + 1] + w; mv = 4; }
      }
      if (j + 1 < m) {
        const s2 = similarity(script[i].key, joined(heard[j], heard[j + 1]).key, JOIN);
        if (s2 && best[i + 1][j + 2] + s2 * size(script[i]) > v) { v = best[i + 1][j + 2] + s2 * size(script[i]); mv = 5; }
      }
      best[i][j] = v;
      move[i][j] = mv;
    }
  }
  const pairs = [];
  for (let i = 0, j = 0; i < n && j < m; ) {
    const mv = move[i][j];
    if (mv === 1) i++;
    else if (mv === 2) j++;
    else if (mv === 3) { pairs.push({ u: [i, i], a: [j, j] }); i++; j++; }
    else if (mv === 4) { pairs.push({ u: [i, i + 1], a: [j, j] }); i += 2; j++; }
    else { pairs.push({ u: [i, i], a: [j, j + 1] }); i++; j += 2; }
  }
  return pairs;
}

/** Splits [s, e] over words in proportion to their length. */
function spread(words, s, e) {
  const total = words.reduce((n, w) => n + weightOf(w), 0);
  let t = s;
  return words.map((w) => { const d = ((e - s) * weightOf(w)) / total; const out = { w, s: t, e: t + d }; t += d; return out; });
}

/** Words of a line spread evenly by length. The fallback when recognition is poor. */
export function weightedWords(text, start, end) {
  return spread(tokensOf(text), start, end).map(round);
}

const round = ({ w, s, e }) => ({ w, s: Math.round(s * 1000) / 1000, e: Math.round(e * 1000) / 1000 });

/** Puts anchored words inside [lo, hi] in order, gives crowded words their share of the room, and fills the rest by length. */
function settle(slots, lo, hi) {
  const out = slots.map((x) => ({ ...x }));
  let prevEnd = lo;
  out.forEach((x) => {
    if (x.s != null) { x.s = Math.min(hi, Math.max(prevEnd, x.s, lo)); x.e = Math.min(hi, Math.max(x.s, x.e)); prevEnd = x.s; }
  });
  for (let i = 0; i < out.length; ) {
    if (out[i].s != null) { i++; continue; }
    let j = i;
    while (j < out.length && out[j].s == null) j++;
    const from = i ? out[i - 1].e : lo, to = j < out.length ? out[j].s : hi;
    spread(out.slice(i, j).map((x) => x.w), from, Math.max(from, to)).forEach((x, k) => Object.assign(out[i + k], x));
    i = j;
  }
  for (let i = 0; i < out.length; ) {
    let j = i + 1;
    while (j < out.length && out[j].s - out[i].s < 0.03) j++;
    if (j - i > 1) {
      const to = j < out.length ? out[j].s : hi;
      spread(out.slice(i, j).map((x) => x.w), out[i].s, Math.min(to, out[i].s + 0.15 * (j - i))).forEach((x, k) => Object.assign(out[i + k], x));
    }
    i = j;
  }
  out.forEach((x, i) => { x.e = Math.max(x.s, Math.min(x.e, out[i + 1]?.s ?? hi, hi)); });
  return out.map(round);
}

const CROWDED = 0.4;
const ROOMY = 0.75;

/**
 * The recogniser can run late through a fast line. Its last words then pile up at the end, and their captions flash by.
 * When one of the last two words has far less time than its length needs at the pace of the line, takes the shortest
 * ending that has enough time for all its words and shares that time by length.
 */
function roomAtEnd(words, lo, hi) {
  const perUnit = (hi - lo) / words.reduce((n, x) => n + weightOf(x.w), 0);
  const need = (x) => perUnit * weightOf(x.w);
  if (!words.slice(-2).some((x) => x.e - x.s < CROWDED * need(x))) return words;
  let from = words.length, want = 0;
  do { from--; want += need(words[from]); } while (from > 0 && hi - words[from].s < ROOMY * want);
  return [...words.slice(0, from), ...spread(words.slice(from).map((x) => x.w), words[from].s, hi).map(round)];
}

const FRAME = 0.01;
const SNAP_WINDOW = 0.12;
const SNAP_GAIN_DB = 3;

/**
 * A recogniser puts a word edge a little off the audio. Where two words touch, moves the shared edge to the quietest
 * frame within SNAP_WINDOW, because words in running speech meet at a dip in loudness. `env` is dBFS per 10 ms frame.
 */
export function snapToDips(words, env) {
  const out = words.map((w) => ({ ...w }));
  for (let k = 0; k + 1 < out.length; k++) {
    const a = out[k], b = out[k + 1];
    if (Math.abs(a.e - b.s) > 0.02) continue;
    const at = Math.round(b.s / FRAME);
    const lo = Math.max(Math.ceil((a.s + 0.05) / FRAME), at - Math.round(SNAP_WINDOW / FRAME));
    const hi = Math.min(Math.floor((b.e - 0.05) / FRAME), at + Math.round(SNAP_WINDOW / FRAME));
    let best = at;
    for (let f = lo; f <= hi; f++) if (env[f] < env[best] - 1e-9 || (env[f] === env[best] && Math.abs(f - at) < Math.abs(best - at))) best = f;
    if (best === at || env[at] - env[best] < SNAP_GAIN_DB) continue;
    a.e = b.s = round1(best * FRAME);
  }
  return out;
}
const round1 = (n) => Math.round(n * 1000) / 1000;

/**
 * Aligns recognised words to the script.
 * @param {{ lines: { text: string, start?: number, end?: number }[], heard: { text: string, start: number, end: number }[], runs?: number[][] }} input
 *   `runs` are the speech stretches of the audio, from speechRuns. Without them the recogniser times are used as they are.
 *   `env` is the loudness of the audio from envelope(). With it, word edges are snapped to dips in loudness.
 * @returns {{ words: { w: string, s: number, e: number }[], match: number }[]}
 */
export function alignScript({ lines, heard, runs, env }) {
  const tokens = lines.map((l) => tokensOf(l.text));
  const flat = tokens.flat();
  const lineOf = tokens.flatMap((t, i) => t.map(() => i));
  const script = unitsOf(flat);
  const hear = unitsOf(heard.map((h) => h.text));
  const pairs = pair(script, hear);
  const clock = runs?.length ? speechClock(runs) : null;
  const seen = new Array(flat.length).fill(false);
  const raw = new Array(flat.length).fill(null);
  for (const { u, a } of pairs) {
    const from = script[u[0]].from, to = script[u[1]].to;
    const s = heard[hear[a[0]].from].start, e = heard[hear[a[1]].to].end;
    spread(flat.slice(from, to + 1), s, e).forEach((x, k) => {
      seen[from + k] = true;
      if (!clock) { raw[from + k] = x; return; }
      const start = clock.inverse(clock.at(x.s), 'start'), end = clock.inverse(clock.at(x.e), 'end');
      if (end > start) raw[from + k] = { w: x.w, s: start, e: end };
    });
  }
  let at = 0;
  return tokens.map((toks, li) => {
    const slots = toks.map((w, k) => raw[at + k] ?? { w, s: null, e: null });
    const matched = toks.filter((_, k) => seen[at + k]).length;
    at += toks.length;
    const anchored = slots.filter((x) => x.s != null);
    const lo = lines[li].start ?? anchored[0]?.s ?? 0;
    const hi = lines[li].end ?? anchored.at(-1)?.e ?? lo;
    let words = settle(slots, lo, hi);
    if (words.length && lines[li].start != null && matched) {
      // A line starts when its speech starts, and ends when its speech ends. The recogniser is least exact at those two edges.
      words[0].s = lo;
      words.at(-1).e = hi;
      words = roomAtEnd(words.map((w) => ({ ...w, e: Math.max(w.e, w.s) })), lo, hi);
    }
    if (env && matched) words = snapToDips(words, env);
    return { words, match: toks.length ? matched / toks.length : 1, lineOf: li };
  });
}

/**
 * What a speech recogniser hears in a file, as [{ text, start, end }]. English only: `hyperframes transcribe` has
 * no reliable timing for Indic languages.
 */
export function transcribe(wav) {
  const dir = mkdtempSync(join(tmpdir(), 'factory-asr-'));
  try {
    const r = spawnSync('npx', ['-y', HYPERFRAMES, 'transcribe', wav, '--model', 'small.en', '--dir', dir], { encoding: 'utf8', maxBuffer: 1 << 26 });
    if (r.status !== 0) throw new Error(`hyperframes transcribe failed: ${String(r.stderr || r.error?.message).trim().slice(-300)}`);
    const heard = JSON.parse(readFileSync(join(dir, 'transcript.json'), 'utf8'));
    if (!Array.isArray(heard) || !heard.length) throw new Error('hyperframes transcribe heard no words in the voice track');
    return heard.map((h) => ({ text: String(h.text), start: Number(h.start), end: Number(h.end) }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
