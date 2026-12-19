const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (c) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
export const mix = (a, b, p) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * p));

export function luminance(color) {
  const [r, g, b] = rgb(color).map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
function saturation(color) {
  const c = rgb(color);
  return (Math.max(...c) - Math.min(...c)) / 255;
}
// Same hue, full colour, lighter: mixing with white would turn red into dull pink.
function vividAt(color, light) {
  const c = rgb(color).map((v) => v / 255);
  const [hi, lo] = [Math.max(...c), Math.min(...c)];
  if (hi === lo) return mix(color, "#ffffff", light);
  const half = 1 - Math.abs(2 * light - 1);
  return hex(c.map((v) => 255 * (light + half * ((v - lo) / (hi - lo) - 0.5))));
}
function glowing(color, ok) {
  for (let light = 0.5; light < 0.97; light += 0.02) if (ok(vividAt(color, light))) return vividAt(color, light);
  return "#ffffff";
}
function until(color, towards, ok) {
  for (let p = 0; p < 1; p += 0.04) {
    const c = mix(color, towards, p);
    if (ok(c)) return c;
  }
  return towards;
}

/** Gives every palette colour a job, and bends a colour until its job is readable. */
export function roles(palette) {
  const colors = palette.filter((c) => /^#[0-9a-f]{6}$/i.test(c));
  const byLight = [...colors].sort((a, b) => luminance(a) - luminance(b));
  const ink = until(byLight[0] ?? "#14162a", "#000000", (c) => luminance(c) < 0.025);
  const paper = until(byLight.at(-1) ?? "#f1e7d0", "#fff8ea", (c) => luminance(c) > 0.66);
  const vivid = [...colors].sort((a, b) => saturation(b) - saturation(a));
  const red = (c) => rgb(c)[0] - Math.max(rgb(c)[1], rgb(c)[2]);
  const strong = vivid.filter((c) => saturation(c) > 0.35).sort((a, b) => red(b) - red(a));
  const accent = strong[0] ?? "#b3261e";
  const night = mix(ink, "#000000", 0.35);
  const warm = [...colors].filter((c) => luminance(c) > 0.3 && saturation(c) > 0.25).sort((a, b) => saturation(b) - saturation(a))[0];
  const quiet = colors.filter((c) => c !== accent && saturation(c) < 0.5 && contrast(c, paper) >= 3 && luminance(c) > 0.05)[0];
  return {
    ink, paper, night,
    accent: until(accent, "#000000", (c) => contrast(c, paper) >= 4.5),
    accentBright: glowing(accent, (c) => contrast(c, ink) >= 5.8),
    captionHot: glowing(warm ?? "#ffc21a", (c) => contrast(c, ink) >= 9.5),
    light: warm ?? "#ffdc8c",
    plain: mix(ink, paper, 0.62),
    plainOnPaper: until(quiet ?? mix(paper, ink, 0.5), ink, (c) => contrast(c, paper) >= 3),
    boardHi: mix(ink, paper, 0.1),
    boardLo: night,
  };
}
