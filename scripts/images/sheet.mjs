// Contact sheets with labels. This ffmpeg has no drawtext, so labels use a small built-in bitmap font.
import { decode, encode } from './pixels.mjs';

// 5x7 glyphs, one string of seven rows per character.
const FONT = {
  A: '.###. #...# #...# ##### #...# #...# #...#', B: '####. #...# #...# ####. #...# #...# ####.',
  C: '.#### #.... #.... #.... #.... #.... .####', D: '####. #...# #...# #...# #...# #...# ####.',
  E: '##### #.... #.... ####. #.... #.... #####', F: '##### #.... #.... ####. #.... #.... #....',
  G: '.#### #.... #.... #.### #...# #...# .###.', H: '#...# #...# #...# ##### #...# #...# #...#',
  I: '##### ..#.. ..#.. ..#.. ..#.. ..#.. #####', J: '..### ...#. ...#. ...#. ...#. #..#. .##..',
  K: '#...# #..#. #.#.. ##... #.#.. #..#. #...#', L: '#.... #.... #.... #.... #.... #.... #####',
  M: '#...# ##.## #.#.# #.#.# #...# #...# #...#', N: '#...# ##..# #.#.# #..## #...# #...# #...#',
  O: '.###. #...# #...# #...# #...# #...# .###.', P: '####. #...# #...# ####. #.... #.... #....',
  Q: '.###. #...# #...# #...# #.#.# #..#. .##.#', R: '####. #...# #...# ####. #.#.. #..#. #...#',
  S: '.#### #.... #.... .###. ....# ....# ####.', T: '##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..',
  U: '#...# #...# #...# #...# #...# #...# .###.', V: '#...# #...# #...# #...# #...# .#.#. ..#..',
  W: '#...# #...# #...# #.#.# #.#.# ##.## #...#', X: '#...# #...# .#.#. ..#.. .#.#. #...# #...#',
  Y: '#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..', Z: '##### ....# ...#. ..#.. .#... #.... #####',
  0: '.###. #...# #..## #.#.# ##..# #...# .###.', 1: '..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.',
  2: '.###. #...# ....# ...#. ..#.. .#... #####', 3: '####. ....# ....# .###. ....# ....# ####.',
  4: '...#. ..##. .#.#. #..#. ##### ...#. ...#.', 5: '##### #.... ####. ....# ....# #...# .###.',
  6: '..##. .#... #.... ####. #...# #...# .###.', 7: '##### ....# ...#. ..#.. .#... .#... .#...',
  8: '.###. #...# #...# .###. #...# #...# .###.', 9: '.###. #...# #...# .#### ....# ...#. .##..',
  '-': '..... ..... ..... ##### ..... ..... .....',
};
const GLYPHS = Object.fromEntries(Object.entries(FONT).map(([k, v]) => [k, v.split(' ').join('')]));

export function textWidth(text, scale) {
  return text.length * 6 * scale - scale;
}

/** Draws `text` into raw rgba. Unknown characters become blanks. */
export function drawText({ w, h, data }, text, x0, y0, scale, rgb = [255, 255, 255]) {
  [...text.toUpperCase()].forEach((ch, n) => {
    const g = GLYPHS[ch];
    if (!g) return;
    for (let gy = 0; gy < 7; gy++) for (let gx = 0; gx < 5; gx++) {
      if (g[gy * 5 + gx] !== '#') continue;
      for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
        const x = x0 + n * 6 * scale + gx * scale + dx;
        const y = y0 + gy * scale + dy;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const i = (y * w + x) * 4;
        data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2]; data[i + 3] = 255;
      }
    }
  });
}

function fillRect({ w, data }, x0, y0, rw, rh, rgb) {
  for (let y = y0; y < y0 + rh; y++) for (let x = x0; x < x0 + rw; x++) {
    const i = (y * w + x) * 4;
    data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2]; data[i + 3] = 255;
  }
}

/** Lays images side by side, each with a label in a dark tag at its top left. */
export async function makeSheet(out, tiles, { cellW = 360, cellH = 640, gap = 8 } = {}) {
  const W = tiles.length * cellW + (tiles.length + 1) * gap;
  const H = cellH + 2 * gap;
  const sheet = { w: W, h: H, data: Buffer.alloc(W * H * 4, 24) };
  for (let i = 0; i < sheet.data.length; i += 4) sheet.data[i + 3] = 255;
  for (const [n, t] of tiles.entries()) {
    const img = await decode(t.file, { size: { w: cellW, h: cellH } });
    const ox = gap + n * (cellW + gap);
    for (let y = 0; y < cellH; y++) img.data.copy(sheet.data, ((y + gap) * W + ox) * 4, y * cellW * 4, (y + 1) * cellW * 4);
    const label = t.label ?? '';
    const scale = 4;
    fillRect(sheet, ox + 10, gap + 10, textWidth(label, scale) + 16, 7 * scale + 16, [0, 0, 0]);
    drawText(sheet, label, ox + 18, gap + 18, scale);
  }
  await encode(out, sheet);
}
