const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

export function lineOf(timing, id) {
  const line = timing.lines.find((l) => l.id === id);
  if (!line) throw new Error(`anchor names line "${id}", which is not in timing.json`);
  return line;
}

/** Seconds for an anchor `{ line, word | frac, offset }`. */
export function resolveAnchor(anchor, timing) {
  const line = lineOf(timing, anchor.line);
  const offset = anchor.offset ?? 0;
  if (anchor.frac !== undefined) return line.start + anchor.frac * (line.end - line.start) + offset;
  if (anchor.word === undefined) return line.start + offset;
  const word = line.words[anchor.word];
  if (!word) throw new Error(`anchor names word ${anchor.word} of line "${line.id}", which has ${line.words.length} words`);
  return word.s + offset;
}

/** The same moment as a fraction of its line, so it holds in a language with other words. */
export function toFraction(anchor, source) {
  if (anchor.word === undefined) return anchor;
  const line = lineOf(source, anchor.line);
  const at = resolveAnchor({ line: anchor.line, word: anchor.word }, source);
  const frac = clamp((at - line.start) / (line.end - line.start || 1), 0, 1);
  const { word, ...rest } = anchor;
  return { ...rest, frac: Number(frac.toFixed(4)) };
}

const isAnchor = (v) => v && typeof v === "object" && typeof v.line === "string";

/** Replaces every anchor in a shot, at any depth. */
export function mapAnchors(value, fn) {
  if (isAnchor(value)) return fn(value);
  if (Array.isArray(value)) return value.map((v) => mapAnchors(v, fn));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapAnchors(v, fn)]));
  return value;
}

/** shots.json written for one voice, retimed for another. */
export const translateShots = (shots, source) => mapAnchors(shots, (a) => toFraction(a, source));
