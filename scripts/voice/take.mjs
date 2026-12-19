// Cuts one recorded take of several lines into one clip per line, so each line can be cached and replaced alone.
import { cutPoints, RATE, speechRuns } from './mix.mjs';
import { MATCH_MIN, alignScript } from './timing.mjs';

/**
 * @param {{ samples: Int16Array, lines: { id: string, text: string }[], heard: { text: string, start: number, end: number }[] }} o
 * @returns {Int16Array[]} one clip per line, in order
 */
export function splitTake({ samples, lines, heard }) {
  const aligned = alignScript({ lines: lines.map((l) => ({ text: l.text })), heard, runs: speechRuns(samples) });
  const lost = lines.filter((_, i) => aligned[i].match < MATCH_MIN).map((l) => l.id);
  if (lost.length) throw new Error(`the recogniser could not find ${lost.join(', ')} in the voice take`);
  const gaps = aligned.slice(0, -1).map((a, i) => [a.words.at(-1).e, aligned[i + 1].words[0].s]);
  const at = [0, ...cutPoints(samples, gaps).map((t) => Math.round(t * RATE)), samples.length];
  return lines.map((_, i) => samples.slice(at[i], at[i + 1]));
}
