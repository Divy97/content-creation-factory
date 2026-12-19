import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { resolveFonts } from '../../scripts/scene/fonts.mjs';
import { cmapOf } from './woff2.mjs';

const dir = (f) => fileURLToPath(new URL(`../../templates/fonts/${f}`, import.meta.url));
const script = (n) => JSON.parse(readFileSync(new URL(`../fixtures/lang/${n}.script.json`, import.meta.url), 'utf8'));
const FONTS = { hi: 'NotoSansDevanagari-Variable.woff2', gu: 'NotoSansGujarati-Variable.woff2' };
const BLOCK = { hi: [0x0900, 0x097f], gu: [0x0a80, 0x0aff] };

for (const lang of ['hi', 'gu']) {
  test(`${lang}: the bundled font has a glyph for every Indic character of the script and the caption`, () => {
    const have = cmapOf(dir(FONTS[lang]));
    const s = script(lang);
    const text = [s.title, s.caption, ...s.lines.map((l) => l.text)].join('');
    const [lo, hi] = BLOCK[lang];
    const indic = [...new Set([...text].map((c) => c.codePointAt(0)).filter((c) => c >= lo && c <= hi))];
    assert.ok(indic.length > 25, `${indic.length} distinct characters`);
    const missing = indic.filter((c) => !have.has(c)).map((c) => `U+${c.toString(16).toUpperCase()}`);
    assert.deepEqual(missing, [], 'characters that would show as boxes');
    for (const c of [0x0964]) assert.ok(have.has(c), 'the danda');
  });

  test(`${lang}: the font is under 300 KB and the scene build finds it`, async () => {
    assert.ok(statSync(dir(FONTS[lang])).size < 300 * 1024);
    process.env.FACTORY_FAKE = '1';
    const family = lang === 'hi' ? 'Noto Sans Devanagari' : 'Noto Sans Gujarati';
    const r = await resolveFonts({ family: 'Courier Prime', lang, cache: '/nonexistent', log: () => {} });
    assert.ok(r.fonts.includes(family), r.fonts.join());
    assert.ok(r.files.includes(dir(FONTS[lang])));
    assert.match(r.css, new RegExp(`font-family: "${family}".*font-weight: 100 900.*url\\("fonts/${FONTS[lang]}"\\)`));
    assert.ok(r.stack.indexOf(family) < r.stack.indexOf('ui-rounded'));
  });
}
