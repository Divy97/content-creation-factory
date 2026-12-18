// Voice stage. Records one clip per script line, lays them on one timeline, sets loudness, and times every word.
// Outputs, in the cut's voice folder: vo.wav, timing.json, and voice.json (what was made and how each line checked out).
// lines/ beside them is the cache of finished clips, so a rerun makes only the lines whose text changed.
import { mkdirSync, renameSync } from 'node:fs';
import { timing as validateTiming } from '../run/validate.mjs';
import { fakeSynthLine } from '../voice/fake.mjs';
import { synthLine } from '../voice/gemini.mjs';
import { assemble, decode, duration, finalize, speechRuns, trimClip } from '../voice/mix.mjs';
import { MATCH_MIN, alignScript, tokensOf, transcribe } from '../voice/timing.mjs';

const WPS = { min: 1.8, max: 3.6 };
const TAKES = 2;
const DURATION_SLACK = 0.25;
const round = (n, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

const isFake = () => process.env.FACTORY_FAKE === '1';

/** Gemini speaks English. Other languages come from scripts/voice/sarvam.mjs, which the Hindi and Gujarati PR adds. */
async function providerFor(lang) {
  if (lang === 'en') return { synthLine, transcribe };
  let mod;
  try { mod = await import('../voice/sarvam.mjs'); } catch { /* not built yet */ }
  if (!mod) throw new Error(`there is no voice for "${lang}" yet. Only English is built`);
  return { synthLine: mod.synthLine, transcribe: mod.transcribe ?? transcribe };
}

const fakeProvider = { synthLine: fakeSynthLine, transcribe: null };

export default (cut) => ({
  id: cut.id === 'draft' ? 'voice' : `voice:${cut.id}`,
  kind: 'script',
  version: 1,
  inputs: () => [cut.script, 'brief.json'],
  outputs: () => [`${cut.voice}/vo.wav`, `${cut.voice}/timing.json`],

  async run(run, { log }) {
    const started = Date.now();
    const script = run.json(cut.script);
    const lines = script.lines;
    const provider = isFake() ? fakeProvider : await providerFor(cut.lang);
    const cacheDir = run.path(`${cut.voice}/lines`);
    const say = async (line, fresh = false) => {
      const take = await provider.synthLine({ text: line.text, delivery: line.delivery, cacheDir, fresh, log });
      log(`  ${line.id}: ${take.cached ? 'cached' : 'made'}`);
      return take;
    };

    const takes = [];
    for (const line of lines) takes.push(await say(line));

    mkdirSync(run.path(cut.voice), { recursive: true });
    const tmp = run.path(`${cut.voice}/vo.tmp.wav`);
    let result;
    for (let attempt = 1; ; attempt++) {
      result = mix(lines, takes, tmp, provider);
      const weak = result.aligned.flatMap((a, i) => (a.match < MATCH_MIN ? [i] : []));
      if (!weak.length || attempt >= TAKES || isFake()) break;
      log(`  new take for ${weak.map((i) => lines[i].id).join(', ')}, the recogniser did not hear them well`);
      for (const i of weak) takes[i] = await say(lines[i], true);
    }
    renameSync(tmp, run.path(`${cut.voice}/vo.wav`));

    const seconds = round(duration(run.path(`${cut.voice}/vo.wav`)), 2);
    run.write(`${cut.voice}/timing.json`, {
      seconds,
      lines: lines.map((l, i) => ({ id: l.id, start: round(result.placed[i].start), end: round(result.placed[i].end), words: result.aligned[i].words })),
    });
    const report = {
      voice: isFake() ? 'fake' : cut.lang === 'en' ? 'gemini' : 'sarvam',
      seconds,
      lufs: round(result.loudness.lufs, 1),
      truePeak: round(result.loudness.truePeak, 1),
      made: takes.filter((t) => !t.cached).length,
      cached: takes.filter((t) => t.cached).length,
      lines: lines.map((l, i) => {
        const words = tokensOf(l.text).length;
        const span = result.placed[i].end - result.placed[i].start;
        return { id: l.id, asr: round(result.aligned[i].match, 2), wps: round(words / span, 2), cached: takes[i].cached };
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
      if (l.asr < MATCH_MIN) reasons.push(`${l.id}: the recogniser heard ${Math.round(l.asr * 100)}% of its words, ${Math.round(MATCH_MIN * 100)}% is the minimum. Change the line text and run again`);
      else if (l.wps < WPS.min || l.wps > WPS.max) reasons.push(`${l.id}: it is spoken at ${l.wps} words a second, the range is ${WPS.min} to ${WPS.max}. Reword the line`);
    }
    const brief = run.json('brief.json');
    if (cut.lang === brief.lang && Math.abs(timing.seconds - brief.seconds) > brief.seconds * DURATION_SLACK) {
      reasons.push(`the voice lasts ${timing.seconds} s, the brief wants ${brief.seconds} s. Edit script.json to fit`);
    }
    return reasons;
  },
});

/** Cuts the takes to their speech, lays them on one timeline, sets loudness, and aligns the words. */
function mix(lines, takes, out, provider) {
  const clips = takes.map((t, i) => {
    const clip = trimClip(t.samples);
    if (!clip.samples.length) throw new Error(`${lines[i].id}: the voice returned silence for this line`);
    return { ...clip, text: lines[i].text, words: t.words };
  });
  const { samples, lines: placed } = assemble(clips);
  const loudness = finalize(samples, out);
  const heard = provider.transcribe
    ? provider.transcribe(out)
    : clips.flatMap((c, i) => (c.words ?? []).map((w) => ({ text: w.w, start: placed[i].start - c.speech[0] + (w.s - c.offset), end: placed[i].start - c.speech[0] + (w.e - c.offset) })));
  const runs = speechRuns(decode(out));
  const aligned = alignScript({ lines: placed.map((p, i) => ({ text: lines[i].text, ...p })), heard, runs });
  return { placed, aligned, loudness };
}
