// Audio work for the voice stage: decode, find speech, cut a take into lines, assemble with gaps, set loudness.
// All audio in memory is 24 kHz mono 16-bit, the format Gemini returns. The final file is 48 kHz.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const RATE = 24000;
export const TARGET_LUFS = -16;
const FRAME = 0.01;
const LEAD_PAD = 0.06;
const TAIL_PAD = 0.12;
const FADE = 0.006;
const LINE_DB = -22;

export function ffmpeg(args, opts = {}) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', ...args], { maxBuffer: 1 << 29, ...opts });
  if (r.error?.code === 'ENOENT') throw new Error('ffmpeg is not installed. Run /factory:doctor');
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${String(r.stderr).trim().slice(0, 400)}`);
  return r;
}

/** Any audio file, or the bytes of one, to mono 16-bit samples at RATE. */
export function decode(source) {
  const piped = Buffer.isBuffer(source);
  const { stdout } = ffmpeg(['-i', piped ? 'pipe:0' : source, '-f', 's16le', '-ar', String(RATE), '-ac', '1', '-'], piped ? { input: source } : {});
  return new Int16Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length - (stdout.length % 2)));
}

export function wavBuffer(samples, rate = RATE) {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + samples.length * 2, 4); head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(samples.length * 2, 40);
  return Buffer.concat([head, Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength)]);
}

/** Level of each 10 ms frame in dBFS. */
export function envelope(x) {
  const n = Math.round(RATE * FRAME);
  const out = new Float32Array(Math.floor(x.length / n));
  for (let f = 0; f < out.length; f++) {
    let s = 0;
    for (let i = f * n; i < (f + 1) * n; i++) s += x[i] * x[i];
    out[f] = 20 * Math.log10(Math.sqrt(s / n) / 32768 + 1e-9);
  }
  return out;
}

/**
 * Stretches of speech as [start, end] seconds. Quiet dips shorter than `bridge` stay inside one stretch, because
 * stop consonants make short dips inside a word.
 */
export function speechRuns(x, { bridge = 0.09, min = 0.04 } = {}) {
  const env = envelope(x);
  const peak = env.reduce((m, v) => Math.max(m, v), -120);
  const floor = Math.min(-42, Math.max(-55, peak - 36));
  const runs = [];
  let start = -1, lastLoud = -1;
  for (let f = 0; f <= env.length; f++) {
    const loud = f < env.length && env[f] >= floor;
    if (loud) { if (start < 0) start = f; lastLoud = f; }
    else if (start >= 0 && (f === env.length || (f - lastLoud) * FRAME >= bridge)) {
      if ((lastLoud + 1 - start) * FRAME >= min) runs.push([start * FRAME, (lastLoud + 1) * FRAME]);
      start = -1;
    }
  }
  return runs;
}

/** Speech time up to t, and its inverse. Used to move a word time that fell in a pause onto the speech around it. */
export function speechClock(runs) {
  const cum = [];
  let total = 0;
  for (const [a, b] of runs) { cum.push(total); total += b - a; }
  const at = (t) => runs.reduce((s, [a, b]) => s + Math.max(0, Math.min(t, b) - a), 0);
  // side 'start' puts a time in a pause at the start of the next speech, 'end' at the end of the previous speech
  const inverse = (v, side) => {
    for (let k = 0; k < runs.length; k++) {
      const len = runs[k][1] - runs[k][0];
      const inside = side === 'start' ? v >= cum[k] - 1e-9 && v < cum[k] + len - 1e-9 : v > cum[k] + 1e-9 && v <= cum[k] + len + 1e-9;
      if (inside) return runs[k][0] + (v - cum[k]);
    }
    return side === 'start' ? (runs.at(-1)?.[1] ?? 0) : (runs[0]?.[0] ?? 0);
  };
  return { at, inverse, total };
}

// The recogniser can place a word this far from where it is spoken.
const HEARD_SLACK = 0.4;

/**
 * Cuts a take into clips at the given boundaries (seconds, one between each pair of lines). The recogniser's times are
 * only a hint, so the cut goes to the middle of a real pause near the boundary: the longest one, less its distance.
 * With no pause near it, the cut goes to the quietest frame.
 */
export function cutPoints(x, gaps) {
  const env = envelope(x);
  const runs = speechRuns(x);
  const pauses = runs.slice(1).map(([s], i) => [runs[i][1], s]);
  return gaps.map(([end, next]) => {
    const [from, to] = [Math.min(end, next), Math.max(end, next)];
    const near = pauses.map(([a, b]) => ({ a, b, away: Math.max(0, a - to, from - b) })).filter((p) => p.away <= HEARD_SLACK);
    if (near.length) {
      const { a, b } = near.reduce((m, p) => (p.b - p.a - p.away > m.b - m.a - m.away ? p : m));
      return (a + b) / 2;
    }
    const lo = Math.max(0, Math.floor((Math.min(end, next) - 0.12) / FRAME)), hi = Math.min(env.length - 1, Math.ceil((Math.max(end, next) + 0.12) / FRAME));
    let best = lo;
    for (let f = lo; f <= hi; f++) if (env[f] < env[best]) best = f;
    return (best + 0.5) * FRAME;
  });
}

/** A clip trimmed to its speech with a short margin on both sides. Returns the samples, where the speech sits in them, and `offset`, the seconds cut off the front. */
export function trimClip(x) {
  const runs = speechRuns(x, { bridge: 0.25 });
  if (!runs.length) return { samples: new Int16Array(0), speech: [0, 0], offset: 0 };
  const a = runs[0][0], b = runs.at(-1)[1];
  const from = Math.max(0, Math.round((a - LEAD_PAD) * RATE)), to = Math.min(x.length, Math.round((b + TAIL_PAD) * RATE));
  return { samples: x.slice(from, to), speech: [(Math.round(a * RATE) - from) / RATE, (Math.round(b * RATE) - from) / RATE], offset: from / RATE };
}

const rms = (x, from, to) => {
  let s = 0;
  for (let i = from; i < to; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, to - from));
};

/** Seconds of silence after a line: a question or a colon waits longer, the hook gets room to land. */
export function gapAfter(text, index) {
  const end = text.trim().slice(-1);
  const base = end === '?' ? 0.5 : end === ':' ? 0.55 : end === '.' || end === '!' ? 0.4 : 0.3;
  return base + (index === 0 ? 0.15 : 0);
}

/**
 * Puts the clips on one timeline. Each clip is `{ samples, speech: [a, b], text }`. Returns the samples and, for each
 * clip, where its speech starts and ends in seconds.
 */
export function assemble(clips, { lead = 0.3, tail = 0.8 } = {}) {
  const placed = [];
  let cursor = lead;
  clips.forEach((c, i) => {
    const start = cursor;
    placed.push({ at: start - c.speech[0], start, end: start + (c.speech[1] - c.speech[0]) });
    cursor = placed[i].end + gapAfter(c.text, i);
  });
  const total = Math.ceil((placed.at(-1).end + tail) * RATE);
  const out = new Float32Array(total);
  clips.forEach((c, i) => {
    const speechFrom = Math.round(c.speech[0] * RATE), speechTo = Math.round(c.speech[1] * RATE);
    const db = 20 * Math.log10(rms(c.samples, speechFrom, speechTo) / 32768 + 1e-9);
    const gain = 10 ** (Math.max(-6, Math.min(6, LINE_DB - db)) / 20);
    const offset = Math.round(placed[i].at * RATE), fade = Math.round(FADE * RATE);
    for (let k = 0; k < c.samples.length; k++) {
      const edge = Math.min(1, k / fade, (c.samples.length - 1 - k) / fade);
      out[offset + k] += c.samples[k] * gain * edge;
    }
  });
  const samples = new Int16Array(total);
  for (let i = 0; i < total; i++) samples[i] = Math.max(-32768, Math.min(32767, Math.round(out[i])));
  return { samples, lines: placed.map(({ start, end }) => ({ start, end })) };
}

function loudnormFilter(extra) {
  return `loudnorm=I=${TARGET_LUFS}:TP=-1.5:LRA=11${extra}`;
}

/** Integrated loudness and true peak of a file. */
export function measure(file, filter = loudnormFilter(':print_format=json')) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-i', file, '-af', filter, '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const json = r.stderr.match(/\{[^{}]*"input_i"[^{}]*\}/)?.[0];
  if (!json) throw new Error(`could not measure loudness: ${r.stderr.slice(-300)}`);
  return JSON.parse(json);
}

/** Writes the final 48 kHz track at -16 LUFS with a true-peak ceiling, using the two-pass loudnorm. */
export function finalize(samples, out) {
  const dir = mkdtempSync(join(tmpdir(), 'factory-mix-'));
  try {
    const raw = join(dir, 'raw.wav');
    writeFileSync(raw, wavBuffer(samples));
    const m = measure(raw);
    const pass = loudnormFilter(`:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`);
    ffmpeg(['-y', '-i', raw, '-af', pass, '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', out]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const m = measure(out);
  return { lufs: Number(m.input_i), truePeak: Number(m.input_tp) };
}

export function duration(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  return Number(r.stdout.trim());
}
