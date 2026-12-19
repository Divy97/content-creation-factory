// Voice stage. Records the script, lays one clip per line on one timeline, sets loudness, and times every word.
// Outputs, in the cut's voice folder: vo.wav, timing.json, and voice.json (what was made and how each line checked out).
// lines/ beside them caches one clip per line, so a rerun speaks only the lines whose text or delivery changed.
// Gemini records the missing lines in one take, which is cut apart (voice/take.mjs). Sarvam returns one clip per line.
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { LENGTH } from '../gates/facts.mjs';
import { timing as validateTiming } from '../run/validate.mjs';
import { readClip, writeClip } from '../voice/cache.mjs';
import * as fake from '../voice/fake.mjs';
import * as gemini from '../voice/gemini.mjs';
import { assemble, decode, duration, envelope, finalize, speechRuns, trimClip, wavBuffer } from '../voice/mix.mjs';
import { splitTake } from '../voice/take.mjs';
import { MATCH_MIN, alignScript, tokensOf, transcribe } from '../voice/timing.mjs';

const WPS = { min: 1.8, max: 3.6 };
const TAKES = 2;
const DURATION_SLACK = 0.1;
const round = (n, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

// One missed word is the recogniser's slip as often as the voice's, and on a short line it is more than 15 percent.
const isWeak = ({ match, missed }) => match < MATCH_MIN && missed > 1;
const isFake = () => process.env.FACTORY_FAKE === '1';

/**
 * A voice provider is { keyOf(line), speak(lines, { log }), transcribe(wavFile, words) -> heard words }.
 * speak returns the samples of one take that holds every line, or an array with one clip per line.
 * Gemini speaks English. Other languages come from scripts/voice/sarvam.mjs, which the Hindi and Gujarati PR adds.
 */
async function providerFor(lang) {
  if (isFake()) return fake;
  if (lang === 'en' && process.env.FACTORY_VOICE !== 'sarvam') return { ...gemini, transcribe };
  let mod;
  try { mod = await import('../voice/sarvam.mjs'); } catch { /* not built yet */ }
  if (!mod) throw new Error(`there is no voice for "${lang}" yet. Only English is built`);
  return lang === 'en' ? { ...mod, transcribe } : { transcribe, ...mod };
}

export default (cut) => ({
  id: cut.id === 'draft' ? 'voice' : `voice:${cut.id}`,
  kind: 'script',
  version: 3,
  inputs: () => [cut.script, 'brief.json'],
  outputs: () => [`${cut.voice}/vo.wav`, `${cut.voice}/timing.json`],

  async run(run, { log }) {
    const started = Date.now();
    const script = run.json(cut.script);
    const lines = script.lines;
    const provider = await providerFor(cut.lang);
    const cacheDir = run.path(`${cut.voice}/lines`);
    mkdirSync(run.path(cut.voice), { recursive: true });

    const clips = new Map();
    const made = new Set();
    // Speaks the given lines and caches each as its own clip.
    const speakLines = async (todo) => {
      log(`  speaking ${todo.map((l) => l.id).join(', ')}`);
      const spoken = await provider.speak(todo, { log });
      let parts = Array.isArray(spoken) ? spoken : [spoken];
      if (!Array.isArray(spoken) && todo.length > 1) {
        const take = run.path(`${cut.voice}/take.tmp.wav`);
        writeFileSync(take, wavBuffer(spoken));
        try {
          const heard = provider.transcribe(take, todo.flatMap((l) => tokensOf(l.text)));
          try { parts = splitTake({ samples: spoken, lines: todo, heard }); } catch (e) {
            // Keep the take and what was heard, so a failed split can be looked at.
            renameSync(take, run.path(`${cut.voice}/take.failed.wav`));
            writeFileSync(run.path(`${cut.voice}/heard.failed.json`), JSON.stringify(heard));
            throw e;
          }
        } finally { rmSync(take, { force: true }); }
      }
      todo.forEach((l, i) => { writeClip(cacheDir, provider.keyOf(l), parts[i]); clips.set(l.id, parts[i]); made.add(l.id); });
    };

    const todo = lines.filter((l) => {
      const hit = readClip(cacheDir, provider.keyOf(l));
      if (hit) clips.set(l.id, hit);
      return !hit;
    });
    if (todo.length) await speakLines(todo);
    log(`  ${lines.length - todo.length} of ${lines.length} lines were cached`);

    const tmp = run.path(`${cut.voice}/vo.tmp.wav`);
    let result;
    for (let attempt = 1; ; attempt++) {
      result = mix(lines, clips, tmp, provider);
      const weak = lines.filter((_, i) => isWeak(result.aligned[i]));
      if (!weak.length || attempt >= TAKES || isFake()) break;
      log(`  new take for ${weak.map((l) => l.id).join(', ')}, the recogniser did not hear them well`);
      await speakLines(weak);
    }
    renameSync(tmp, run.path(`${cut.voice}/vo.wav`));

    const seconds = round(duration(run.path(`${cut.voice}/vo.wav`)), 2);
    run.write(`${cut.voice}/timing.json`, {
      seconds,
      lines: lines.map((l, i) => ({ id: l.id, start: round(result.placed[i].start), end: round(result.placed[i].end), words: result.aligned[i].words })),
    });
    const report = {
      voice: isFake() ? 'fake' : cut.lang === 'en' && process.env.FACTORY_VOICE !== 'sarvam' ? 'gemini' : 'sarvam',
      seconds,
      lufs: round(result.loudness.lufs, 1),
      truePeak: round(result.loudness.truePeak, 1),
      made: made.size,
      cached: lines.length - made.size,
      lines: lines.map((l, i) => {
        const span = result.placed[i].end - result.placed[i].start;
        const wps = round(result.aligned[i].count / span, 2);
        // Pace is a note for a human to check by ear. The voice speeds up and slows down on its own.
        return { id: l.id, asr: round(result.aligned[i].match, 2), missed: result.aligned[i].missed, wps, ...(wps < WPS.min || wps > WPS.max ? { note: `${wps} words a second is outside ${WPS.min} to ${WPS.max}, listen to it` } : {}), cached: !made.has(l.id) };
      }),
      makeSeconds: round((Date.now() - started) / 1000, 1),
    };
    run.write(`${cut.voice}/voice.json`, report);
    run.state.voice = { ...run.state.voice, [cut.id]: { seconds, made: report.made, cached: report.cached, asr: Math.min(...report.lines.map((l) => l.asr)), makeSeconds: report.makeSeconds } };
    log(`voice done, ${seconds.toFixed(1)} s`);
  },

  gate(run) {
    const reasons = [];
    const timing = run.json(`${cut.voice}/timing.json`);
    const script = run.json(cut.script);
    reasons.push(...validateTiming(timing, script));
    const report = run.json(`${cut.voice}/voice.json`);
    for (const l of report.lines) {
      if (isWeak({ match: l.asr, missed: l.missed })) reasons.push(`${l.id}: the recogniser heard ${Math.round(l.asr * 100)}% of its words, ${Math.round(MATCH_MIN * 100)}% is the minimum. Change the line text and run again`);
    }
    // brief.seconds is only a guide. The voice may differ from the estimate the script gate used, so the bounds get some slack.
    if (timing.seconds < LENGTH.min * (1 - DURATION_SLACK) || timing.seconds > LENGTH.max * (1 + DURATION_SLACK)) {
      reasons.push(`the voice lasts ${timing.seconds} s, a video needs ${LENGTH.min} to ${LENGTH.max} s. Edit script.json to fit`);
    }
    return reasons;
  },
});

/** Lays the line clips on one timeline, sets loudness, and aligns the words. */
function mix(lines, clips, out, provider) {
  const placedClips = lines.map((l) => {
    const clip = trimClip(clips.get(l.id));
    if (!clip.samples.length) throw new Error(`${l.id}: the voice returned silence for this line`);
    return { ...clip, text: l.text };
  });
  const { samples, lines: placed } = assemble(placedClips);
  const loudness = finalize(samples, out);
  const heard = provider.transcribe(out, lines.flatMap((l) => tokensOf(l.text)));
  const wave = decode(out);
  const aligned = alignScript({ lines: placed.map((p, i) => ({ text: lines[i].text, ...p })), heard, runs: speechRuns(wave), env: envelope(wave) })
    .map((a, i) => ({ ...a, count: tokensOf(lines[i].text).length, missed: Math.round(tokensOf(lines[i].text).length * (1 - a.match)) }));
  return { placed, aligned, loudness };
}
