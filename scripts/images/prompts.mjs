// Image prompt text. Every prompt starts with "TASK: <kind>" and says there is no text.
import { KEYS } from './key.mjs';

export const NO_TEXT = 'NO text, letters, numbers, logos, signs, labels or watermarks anywhere in the image, not even as texture or decoration.';
const CALM = 'Keep the top 18 percent and the bottom 22 percent calm and low in detail: captions are added later in code.';
const REF_STYLE = 'The attached image is the style reference. Match its medium, material, light, palette, texture and level of finish exactly. Do not copy its composition.';

const one = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

function head(task, style, scene) {
  const lines = [`TASK: ${task}`];
  if (style?.style) lines.push(`STYLE: ${one(style.style)}`);
  if (style?.palette?.length) lines.push(`PALETTE: ${style.palette.join(', ')}`);
  if (scene) lines.push(`SCENE: ${one(scene)}`);
  return lines;
}

/** Peak, hook, or end frame of a look. `withRef` is true once a peak frame exists to attach. */
export function framePrompt(task, look, withRef) {
  const lines = head(task, look, look[task]);
  lines.push(`COMPOSITION: 9:16 portrait. ${CALM} ${NO_TEXT}`);
  if (withRef) lines.push(REF_STYLE);
  return lines.join('\n');
}

export function keyframePrompt(shot, style) {
  const lines = head('keyframe', style, shot.scene);
  lines.push(`COMPOSITION: 9:16 portrait. ${CALM} ${NO_TEXT}`);
  if (shot.technique === 'data') lines.push('This image is only a backdrop. Code draws every label, number and chart on top later, so draw none of them and keep a wide, calm area free for them.');
  lines.push(REF_STYLE);
  return lines.join('\n');
}

export function platePrompt(shot, style) {
  const gone = shot.layers.map((l) => one(l.isolate)).join('; ');
  const lines = head('plate', style, shot.scene);
  lines.push(
    `Recreate the attached keyframe as an EMPTY CLEAN PLATE: identical camera, framing, background, light, palette, texture and style, every remaining element in exactly the same position and size, but WITHOUT these elements: ${gone}.`,
    'Paint what would be behind them, complete and plausible. Nothing of them may remain: no shadow, outline, glow or ghost.',
    `9:16 portrait. ${NO_TEXT}`,
  );
  return lines.join('\n');
}

export function layerPrompt(shot, layer, style) {
  const key = KEYS[shot.key] ?? KEYS.green;
  const lines = head('layer', style, shot.scene);
  lines.push(
    `Layer extraction from the attached keyframe. Keep ONLY this element: ${one(layer.isolate)}. Keep it in EXACTLY the same position, size, angle and framing as in the keyframe. Where it runs out of the frame, it still runs out of the frame at the same place.`,
    `Replace EVERYTHING else (background, other objects, other hands, shadows) with perfectly flat uniform ${key.name} (${key.hex}). No shadow, glow, gradient or texture on the ${key.hex} area.`,
    `Keep the element itself untouched: its exact textures, colours, light, glow and translucency. Do not tint it ${key.name.replace('pure ', '')}, and do not paint any ${key.name.replace('pure ', '')} on its edges.`,
    `9:16 portrait, the same framing as the keyframe. ${NO_TEXT}`,
  );
  return lines.join('\n');
}

export function posePrompt(shot, pose, style) {
  const lines = head('pose', style, shot.scene);
  lines.push(
    'This is ONE frame of a stop-motion sequence. The attached keyframe is the exact reference for camera, framing, background, light, palette and style. Keep the camera, the zoom and everything not named below identical to it.',
    `CHANGE: ${one(pose.prompt)}`,
    `9:16 portrait. ${NO_TEXT}`,
  );
  return lines.join('\n');
}

/** Added to a prompt before a regeneration. */
export function withReasons(prompt, reasons) {
  return `${prompt}\n\nThe previous attempt was rejected. Fix this: ${reasons.join('; ')}.`;
}
