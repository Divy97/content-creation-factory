import { rmSync } from "node:fs";
import { join } from "node:path";
import { ffmpeg } from "../scene/media.mjs";
import { synth } from "./sfx.mjs";
import { RATE, floats, writeWav } from "./wav.mjs";

export const TARGET = -14;
export const CEILING = -1;

export async function loudness(file) {
  const { stderr } = await ffmpeg(["-i", file, "-af", "ebur128=peak=true", "-f", "null", "-"]);
  const end = stderr.slice(stderr.lastIndexOf("Summary:"));
  return { lufs: Number(/I:\s+(-?[\d.]+|-inf)/.exec(end)?.[1]), peak: Number(/Peak:\s+(-?[\d.]+|-inf)/.exec(end)?.[1]) };
}

async function roomTone(seconds) {
  const graph = `anoisesrc=c=brown:seed=3:d=${seconds}:r=${RATE}:a=0.5,highpass=f=45,lowpass=f=420,volume=0.11[a];anoisesrc=c=pink:seed=5:d=${seconds}:r=${RATE}:a=0.5,highpass=f=500,lowpass=f=3800,volume=0.0075[b];[a][b]amix=inputs=2:normalize=0[out]`;
  const { stdout } = await ffmpeg(["-loglevel", "error", "-filter_complex", graph, "-map", "[out]", "-f", "f32le", "-ac", "1", "-ar", String(RATE), "-"]);
  return floats(stdout);
}

/** 0 inside a hush, 1 outside it, with short ramps. Sounds that start inside the hush still play. */
export function hushGain(hushes, t) {
  return hushes.reduce((g, h) => Math.min(g, Math.max(0, Math.min(1, Math.max((h.at - t) / 0.08 + 1, (t - h.at - h.dur) / 0.25)))), 1);
}

/** Voice, sounds and room in one file near -14 LUFS with a true peak under -1 dB. */
export async function mixAudio({ voice, cues, hushes, seconds, out, dir }) {
  const total = Math.round(seconds * RATE);
  const bank = new Map();
  await Promise.all([...new Set(cues.map((c) => c.name))].map(async (name) => bank.set(name, await synth(name))));

  const effects = new Float32Array(total);
  for (const cue of cues) {
    const sound = bank.get(cue.name);
    const at = Math.round(cue.at * RATE);
    const cut = hushes.find((h) => h.at > cue.at)?.at ?? Infinity;
    for (let i = 0; i < sound.length && at + i < total; i++) {
      const t = (at + i) / RATE;
      effects[at + i] += sound[i] * cue.gain * (t < cut ? 1 : Math.max(0, 1 - (t - cut) / 0.08));
    }
  }
  const bed = (await roomTone(seconds)).slice(0, total).map((v, i) => v * hushGain(hushes, i / RATE) * Math.min(1, i / RATE / 0.4, (total - i) / RATE / 0.5));

  const tmp = (name) => join(dir, `.${name}.wav`);
  writeWav(tmp("effects"), effects);
  writeWav(tmp("bed"), bed);
  const spoken = await loudness(voice);
  const lift = Number.isFinite(spoken.lufs) && spoken.lufs > -60 ? -16 - spoken.lufs : 0;
  const graph = [
    `[0:a]aformat=channel_layouts=mono,aresample=${RATE},highpass=f=70,volume=${lift.toFixed(2)}dB,acompressor=threshold=-19dB:ratio=2.4:attack=6:release=140:makeup=1.6,apad=whole_dur=${seconds},atrim=0:${seconds},asplit=3[voice][k1][k2]`,
    `[1:a][k1]sidechaincompress=threshold=0.035:ratio=3.2:attack=12:release=260:makeup=1[fx]`,
    `[2:a][k2]sidechaincompress=threshold=0.03:ratio=2:attack=40:release=500:makeup=1[room]`,
    `[voice][fx][room]amix=inputs=3:normalize=0:duration=longest[out]`,
  ].join(";");
  await ffmpeg(["-loglevel", "error", "-i", voice, "-i", tmp("effects"), "-i", tmp("bed"), "-filter_complex", graph, "-map", "[out]", "-c:a", "pcm_f32le", "-ar", String(RATE), tmp("mix")]);

  // A limiter lowers loudness a little, so find the gain by measuring the result.
  let gain = TARGET - (await loudness(tmp("mix"))).lufs;
  if (!Number.isFinite(gain)) gain = 0;
  let result;
  for (let pass = 0; pass < 4; pass++) {
    const master = `volume=${gain.toFixed(2)}dB,aresample=192000,alimiter=limit=${10 ** ((CEILING - 0.6) / 20)}:attack=4:release=70:level=disabled,aresample=${RATE},pan=stereo|c0=c0|c1=c0`;
    await ffmpeg(["-loglevel", "error", "-i", tmp("mix"), "-af", master, "-t", String(seconds), "-c:a", "pcm_s16le", out]);
    result = await loudness(out);
    const miss = TARGET - result.lufs;
    if (!Number.isFinite(miss) || Math.abs(miss) < 0.3) break;
    gain += miss;
  }
  for (const name of ["effects", "bed", "mix"]) rmSync(tmp(name), { force: true });
  return result;
}
