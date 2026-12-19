import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const LOCAL = fileURLToPath(new URL("../../templates/fonts/", import.meta.url));
// Google serves woff2 with unicode ranges only to a browser it knows.
const AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const SCRIPTS = { hi: "Noto Sans Devanagari", gu: "Noto Sans Gujarati" };
const FALLBACK = 'ui-rounded, "Avenir Next", "Segoe UI", system-ui, sans-serif';

async function get(url, kind) {
  const res = await fetch(url, { headers: { "User-Agent": AGENT }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return kind === "text" ? res.text() : Buffer.from(await res.arrayBuffer());
}

/** Downloads a Google font once into `cache` and returns its @font-face rules with local paths. */
async function googleFont(family, cache) {
  const slug = family.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const sheet = join(cache, `${slug}.css`);
  if (existsSync(sheet)) return readFileSync(sheet, "utf8");
  const name = encodeURIComponent(family).replace(/%20/g, "+");
  let css;
  // A display face often ships one weight. Asking for a missing weight is an error, so ask for less.
  for (const axis of [":wght@400;700", ":wght@400", ""]) {
    css = await get(`https://fonts.googleapis.com/css2?family=${name}${axis}&display=block`, "text").catch((e) => {
      if (!/HTTP 400/.test(e.message)) throw e;
    });
    if (css) break;
  }
  if (!css) return null;
  mkdirSync(cache, { recursive: true });
  const faces = [...css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*(@font-face\s*\{[^}]*\})/g)].filter(([, subset]) => /^(latin|latin-ext|devanagari|gujarati)$/.test(subset));
  const rules = await Promise.all(
    faces.map(async ([, subset, rule], i) => {
      const url = /url\((https:[^)]+)\)/.exec(rule)[1];
      const file = `${slug}-${subset}-${i}.woff2`;
      writeFileSync(join(cache, file), await get(url));
      return rule.replace(url, `fonts/${file}`);
    }),
  );
  const single = !/font-weight:\s*700/.test(css);
  const text = rules.map((r) => (single ? r.replace(/font-weight:\s*\d+/, "font-weight: 400 700") : r)).join("\n");
  writeFileSync(sheet, text);
  return text;
}

function bundledFont(family) {
  const want = family.replace(/\s+/g, "").toLowerCase();
  const files = existsSync(LOCAL) ? readdirSync(LOCAL).filter((f) => /\.(woff2?|ttf|otf)$/i.test(f) && f.replace(/[\s_-]+/g, "").toLowerCase().startsWith(want)) : [];
  if (!files.length) return null;
  const weight = (f) => (files.length === 1 || /wght|variable/i.test(f) ? "100 900" : /bold|700/i.test(f) ? "700" : "400");
  return {
    files: files.map((f) => join(LOCAL, f)),
    css: files.map((f) => `@font-face { font-family: "${family}"; font-style: normal; font-weight: ${weight(f)}; font-display: block; src: url("fonts/${basename(f)}"); }`).join("\n"),
  };
}

/** Finds files for the style font and for the script of the language. Missing fonts fall back, and `log` says so. */
export async function resolveFonts({ family, lang, cache, log = () => {} }) {
  const wanted = [...new Set([family, SCRIPTS[lang]].filter(Boolean))];
  const faces = [];
  const found = [];
  const files = [];
  for (const name of wanted) {
    const own = bundledFont(name);
    let css = own?.css;
    if (own) files.push(...own.files);
    else if (process.env.FACTORY_FAKE === "1") css = null;
    else css = await googleFont(name, cache).catch((e) => (log(`font ${name}: ${e.message}`), null));
    if (css) {
      faces.push(css);
      found.push(name);
      if (!own) files.push(...[...css.matchAll(/fonts\/([\w.-]+)/g)].map((m) => join(cache, m[1])));
    } else log(`font "${name}" is not available, using a system font`);
  }
  return { css: faces.join("\n"), fonts: found, files: [...new Set(files)], stack: [...found.map((f) => `"${f}"`), FALLBACK].join(", ") };
}
