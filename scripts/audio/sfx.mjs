import { ffmpeg } from "../scene/media.mjs";
import { RATE, floats } from "./wav.mjs";

// Each sound is a few physical parts: a strike, a body that rings, and the texture of the material.
// All of them then pass through one small room, so they belong to the same place.

const tone = (expr, d) => `aevalsrc='${expr}':s=${RATE}:d=${d},afade=t=out:st=${d - 0.04}:d=0.04`;
const sweep = (from, to, fall, decay, gain = 1) => `${gain}*exp(-${decay}*t)*sin(2*PI*(${to}*t+(${from}-${to})*(1-exp(-${fall}*t))/${fall}))`;
const modes = (list) => list.map(([f, decay, gain]) => `${gain}*exp(-${decay}*t)*sin(2*PI*${f}*t)`).join("+");
const air = (lo, hi, env, d, seed, gain = 1) =>
  `anoisesrc=c=white:seed=${seed}:d=${d}:r=${RATE},highpass=f=${lo},highpass=f=${lo},lowpass=f=${hi},lowpass=f=${hi},aeval='${gain}*val(0)*(${env})':c=same`;
// Noise cut into uneven grains: fibres letting go one after another.
const fibre = (lo, hi, env, d, seed, { hold = 190, snap = 5, gain = 1 } = {}) =>
  `aevalsrc='st(0,if(lt(mod(n,${hold}),1),random(${seed % 9}),ld(0)));(random(${(seed % 7) + 1})*2-1)*pow(ld(0),${snap})*(${env})':s=${RATE}:d=${d},highpass=f=${lo},highpass=f=${lo},lowpass=f=${hi},volume=${gain}`;
const late = (part, ms, gain = 1) => `${part},volume=${gain},adelay=${ms}`;
const bump = (centre, width) => `exp(-pow((t-${centre})/${width},2))`;

const knockBody = modes([[172, 26, 0.8], [318, 34, 0.5], [546, 48, 0.32], [905, 70, 0.16]]);
const tick = [air(2200, 9000, "exp(-420*t)", 0.08, 11, 2.2), tone(modes([[1870, 170, 0.35], [3140, 230, 0.2], [240, 75, 0.5]]), 0.12)];

/** name -> { parts, d: seconds, peak: level at gain 1, room: wet amount } */
export const SFX = {
  click: { d: 0.25, peak: 0.42, room: 0.16, parts: [...tick, ...tick.map((p) => late(p, 46, 0.6))] },
  tick: { d: 0.2, peak: 0.26, room: 0.14, parts: [air(1800, 6000, "exp(-520*t)", 0.06, 21, 1.6), tone(modes([[1240, 190, 0.4], [2210, 260, 0.2]]), 0.1)] },
  pop: { d: 0.25, peak: 0.36, room: 0.1, parts: [tone(sweep(620, 190, 38, 34), 0.2), air(900, 5200, "exp(-300*t)", 0.05, 31, 0.7)] },
  thump: { d: 0.7, peak: 0.62, room: 0.12, parts: [tone(sweep(118, 47, 24, 10), 0.6), air(60, 420, "exp(-30*t)", 0.3, 41, 3), air(900, 3600, "exp(-110*t)", 0.08, 42, 0.35)] },
  drop: { d: 0.8, peak: 0.55, room: 0.2, parts: [tone(knockBody, 0.4), air(300, 3200, "exp(-90*t)", 0.1, 51, 0.9), late(tone(knockBody, 0.3), 128, 0.34), late(tone(knockBody, 0.3), 208, 0.14), tone(sweep(96, 55, 30, 18, 0.7), 0.4)] },
  stamp: { d: 0.6, peak: 0.66, room: 0.18, parts: [tone(sweep(150, 58, 34, 16), 0.4), air(420, 4600, "exp(-75*t)", 0.12, 61, 1.3), tone(modes([[214, 30, 0.4], [431, 44, 0.2]]), 0.3)] },
  knock: { d: 0.7, peak: 0.5, room: 0.24, parts: [tone(knockBody, 0.4), air(500, 4000, "exp(-160*t)", 0.06, 71, 0.7), late(tone(knockBody, 0.4), 190, 0.82), late(air(500, 4000, "exp(-160*t)", 0.06, 72, 0.7), 190, 0.8)] },
  rip: {
    d: 0.85, peak: 0.5, room: 0.1,
    parts: [
      fibre(900, 7800, "min(1,t*22)*exp(-pow(max(0,t-0.34)/0.16,2))", 0.75, 81, { hold: 150, snap: 4, gain: 2 }),
      fibre(350, 2600, "min(1,t*30)*exp(-pow(max(0,t-0.26)/0.15,2))", 0.75, 82, { hold: 410, snap: 6, gain: 2.6 }),
      air(1600, 9000, `0.35*${bump(0.33, 0.14)}`, 0.75, 83),
    ],
  },
  rustle: {
    d: 0.75, peak: 0.24, room: 0.14,
    parts: [
      fibre(1500, 8200, `${bump(0.09, 0.06)}+0.7*${bump(0.27, 0.08)}+0.45*${bump(0.48, 0.07)}`, 0.7, 91, { hold: 260, snap: 3 }),
      air(2400, 9500, `0.25*${bump(0.12, 0.07)}+0.2*${bump(0.3, 0.1)}`, 0.7, 92),
    ],
  },
  scratch: { d: 0.8, peak: 0.24, room: 0.1, parts: [fibre(1900, 6800, "pow(abs(sin(2*PI*3.3*t+0.4)),1.6)*min(1,t*30)*min(1,(0.72-t)*14)", 0.72, 101, { hold: 70, snap: 2 }), air(500, 1500, "0.18*pow(abs(sin(2*PI*3.3*t+0.4)),2)", 0.7, 102)] },
  whoosh: { d: 0.75, peak: 0.34, room: 0.12, parts: [air(160, 620, bump(0.36, 0.17), 0.75, 111, 3.2), air(600, 1900, bump(0.31, 0.11), 0.75, 112, 1.5), air(1900, 5200, bump(0.27, 0.075), 0.75, 113, 0.55)] },
  swish: { d: 0.4, peak: 0.24, room: 0.1, parts: [air(700, 2600, bump(0.13, 0.055), 0.36, 121, 1.4), air(2600, 7000, bump(0.11, 0.04), 0.36, 122, 0.6)] },
  riser: {
    d: 1.9, peak: 0.4, room: 0.2,
    parts: [
      air(180, 700, "pow(t/1.7,2)*min(1,(1.78-t)*25)", 1.78, 131, 2.4),
      air(900, 3600, "pow(t/1.7,4)*min(1,(1.78-t)*25)", 1.78, 132, 1.3),
      tone("pow(t/1.7,2.4)*min(1,(1.78-t)*25)*(0.3*sin(2*PI*(58*t+16*t*t))+0.18*sin(2*PI*(87.4*t+24*t*t))+0.12*sin(2*PI*(116.5*t+32.2*t*t)))", 1.78),
    ],
  },
  chime: { d: 2.6, peak: 0.26, room: 0.4, parts: [tone(`min(1,t*260)*(${modes([[392, 1.7, 0.5], [393.6, 1.9, 0.4], [1082, 2.7, 0.26], [2118, 4.4, 0.12], [3490, 7.5, 0.05]])})`, 2.4), air(2500, 8000, "exp(-260*t)", 0.05, 141, 0.16)] },
  coin: { d: 1.1, peak: 0.28, room: 0.22, parts: [tone(modes([[2230, 11, 0.4], [3610, 14, 0.34], [5170, 18, 0.22], [7420, 26, 0.12]]), 0.8), late(tone(modes([[2310, 13, 0.4], [3740, 16, 0.3], [5330, 22, 0.2]]), 0.6), 92, 0.55), air(3000, 9000, "exp(-380*t)", 0.05, 151, 0.5)] },
  hum: { d: 2.8, peak: 0.14, room: 0.05, parts: [tone(`min(1,t*4)*min(1,(2.8-t)*1.4)*(0.5*sin(2*PI*100*t)+0.26*sin(2*PI*200*t+0.7)+0.13*sin(2*PI*300*t)+0.07*sin(2*PI*500*t+1.1))*(0.9+0.1*sin(2*PI*0.7*t))`, 2.8), air(2800, 6500, "min(1,t*4)*min(1,(2.8-t)*1.4)*0.05*pow(abs(sin(2*PI*100*t)),6)", 2.8, 161)] },
  sizzle: { d: 1.8, peak: 0.2, room: 0.06, parts: [fibre(2600, 10500, "min(1,t*9)*exp(-1.5*t)*min(1,(1.75-t)*5)", 1.75, 171, { hold: 95, snap: 5, gain: 2 }), air(3200, 9800, "0.22*min(1,t*9)*exp(-1.7*t)*min(1,(1.75-t)*5)", 1.75, 172)] },
};
/** Every name a shot may use. `hush` stops the room instead of making a sound. */
export const SFX_NAMES = [...Object.keys(SFX), "hush"];

const ROOM = `anoisesrc=c=white:seed=7:d=0.5:r=${RATE},lowpass=f=5200,highpass=f=180,aeval='val(0)*exp(-13*t)*0.09':c=same`;

/** Renders one sound to mono float samples at 48 kHz, peaking at its set level. */
export async function synth(name) {
  const spec = SFX[name];
  if (!spec) throw new Error(`unknown sound "${name}", use one of ${SFX_NAMES.join(", ")}`);
  const ins = spec.parts.map((p, i) => `${p},apad=whole_dur=${spec.d}[p${i}]`);
  const names = spec.parts.map((_, i) => `[p${i}]`).join("");
  const graph = [
    ...ins,
    `${names}amix=inputs=${spec.parts.length}:normalize=0:duration=first,asplit[dry][send]`,
    `${ROOM}[ir]`,
    `[send][ir]afir=dry=1:wet=1:irnorm=-1,volume=${spec.room * 9}[wet]`,
    `[dry][wet]amix=inputs=2:normalize=0:duration=longest,highpass=f=32,afade=t=in:d=0.001,apad=pad_dur=0.1,afade=t=out:st=${(spec.d - 0.06).toFixed(3)}:d=0.14[out]`,
  ].join(";");
  const { stdout } = await ffmpeg(["-loglevel", "error", "-filter_complex", graph, "-map", "[out]", "-f", "f32le", "-ac", "1", "-ar", String(RATE), "-"]);
  const samples = floats(stdout);
  const top = samples.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9);
  return samples.map((v) => (v * spec.peak) / top);
}
