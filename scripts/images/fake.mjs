// Offline stand-in for an image model. Draws with ffmpeg, and is deterministic for a prompt.
// Prompts start with "TASK: <kind>". Frames of one shot share a background (the SCENE line),
// so plate alignment and drift gates see what a real model should deliver. A layer is a real
// ellipse on the key colour, where the keyframe has its own.
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const W = 720;
const H = 1280;

const seedOf = (s) => createHash('sha1').update(s).digest().readUInt32BE(0);
const hex = (n) => (n & 0xffffff).toString(16).padStart(6, '0');
const line = (prompt, tag) => new RegExp(`^${tag}:\\s*(.*)$`, 'm').exec(prompt)?.[1] ?? '';

export async function generate({ prompt, out }) {
  const task = /^TASK:\s*(\w+)/m.exec(prompt)?.[1] ?? 'image';
  const shotTask = ['keyframe', 'plate', 'layer', 'pose'].includes(task);
  const base = seedOf(shotTask ? line(prompt, 'SCENE') : line(prompt, 'STYLE') || prompt);
  const mine = seedOf(prompt);
  const c0 = hex(base) , c1 = hex(base >>> 8);
  const dark = (c) => `0x${hex(parseInt(c, 16) & 0x3f3f3f)}`;

  const chain = [
    `gradients=s=${W}x${H}:c0=${dark(c0)}:c1=${dark(c1)}:x0=0:y0=0:x1=${(base % 300) + 100}:y1=${H}:seed=${base % 1000}:d=1:r=1`,
    `format=yuv444p,noise=c0s=26:c0f=u:all_seed=${base % 9999},format=rgb24`,
    `drawbox=x=0:y=${H * 0.62 | 0}:w=${W}:h=${H * 0.04 | 0}:c=0x${hex(base >>> 4)}@0.9:t=fill`,
    `drawbox=x=${(base % 120) + 40}:y=${H * 0.2 | 0}:w=${W * 0.3 | 0}:h=${H * 0.12 | 0}:c=0x${hex(base >>> 12)}@0.8:t=fill`,
    `drawbox=x=${W - 220}:y=${H * 0.28 | 0}:w=160:h=${H * 0.3 | 0}:c=0x${hex(base >>> 16)}@0.7:t=fill`,
  ];

  // A scene that says KEEP-SUBJECT gets plates that still show the subject, like a model that will not paint it out.
  const stubborn = task === 'plate' && /KEEP-SUBJECT/.test(line(prompt, 'SCENE'));
  // The subject of a keyframe and of its layers sits in one place, as a real layer does, so a plate gate has something to compare.
  const at = task === 'keyframe' || task === 'layer' || stubborn ? seedOf(`${line(prompt, 'SCENE')}\u0000subject`) : mine;
  const cx = 160 + (at % (W - 320));
  const cy = 300 + ((at >>> 8) % (H - 700));
  const rx = 120 + (at % 90);
  const ry = 140 + ((at >>> 4) % 120);
  const keyColour = /#00FF00/i.test(prompt) ? [0, 255, 0] : /#FF00FF/i.test(prompt) ? [255, 0, 255] : null;
  // Bright on the dark scene, dark on the bright key colour, so contrast is always clear.
  // A stubborn plate paints the subject in the keyframe's own colour.
  const paint = /KEEP-SUBJECT/.test(line(prompt, 'SCENE')) && (task === 'keyframe' || stubborn) ? seedOf(`${line(prompt, 'SCENE')}\u0000colour`) : mine;
  const rgb = keyColour
    ? [(mine >>> 3) & 63, (mine >>> 11) & 63, (mine >>> 19) & 63]
    : [((paint >>> 3) & 127) + 128, ((paint >>> 11) & 127) + 128, ((paint >>> 19) & 127) + 128];
  const inside = `lt(hypot((X-${cx})/${rx},(Y-${cy})/${ry}),1)`;

  let graph;
  if (task === 'layer' && keyColour) {
    graph = `color=c=0x${hex(keyColour[0] << 16 | keyColour[1] << 8 | keyColour[2])}:s=${W}x${H},format=rgb24,` +
      `geq=r='if(${inside},${rgb[0]},${keyColour[0]})':g='if(${inside},${rgb[1]},${keyColour[1]})':b='if(${inside},${rgb[2]},${keyColour[2]})'`;
  } else if (task === 'plate' && !stubborn) {
    graph = chain.join(',');
  } else {
    graph = `${chain.join(',')},format=rgb24,geq=r='if(${inside},${rgb[0]},r(X,Y))':g='if(${inside},${rgb[1]},g(X,Y))':b='if(${inside},${rgb[2]},b(X,Y))'`;
  }
  await run('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', graph, '-frames:v', '1', out]);
}
