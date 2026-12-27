// The art director. One task reads the top three concepts and designs a style for each.
import { RUN_HOUSE, runLook } from '../house.mjs';
import { look as lookShape } from '../run/validate.mjs';

const words = (s) => String(s ?? '').trim().split(/\s+/).filter(Boolean);
const bag = (s) => new Set(words(s).map((w) => w.toLowerCase().replace(/[^a-z]/g, '')).filter((w) => w.length > 3));
const CUT_PAPER = /cut[- ]?paper|paper[- ]?cut|papercut/i;

export function topIds(judge, n = 3) {
  return (judge?.ranking ?? []).slice(0, n).map((r) => r.id);
}

/**
 * Reasons a look.json is not acceptable. `ids` are the judge's top three concept ids, in rank order.
 * `house` is the creator's house look: all three share it, so its words do not count as alike.
 */
export function lookReasons(look, ids, house = null) {
  const shape = lookShape(look, { ids, count: ids.length });
  if (shape.length) return shape;
  const list = look.looks;
  const out = [];
  const got = list.map((l) => l.conceptId);
  if (ids.some((id) => !got.includes(id))) out.push(`looks must cover exactly these concepts: ${ids.join(', ')}`);
  for (const l of list) {
    const at = `look ${l.conceptId}`;
    if (l.palette.length < 3 || l.palette.length > 6) out.push(`${at}: palette needs 3 to 6 hex colours`);
    if (words(l.style).length < 30) out.push(`${at}: style is too thin, name material, light, palette, texture and what it must not look like (30 words or more)`);
    for (const f of ['peak', 'hook', 'end']) {
      if (words(l[f]).length < 15) out.push(`${at}: ${f} needs a full image prompt (15 words or more)`);
      if (/["“”]/.test(l[f])) out.push(`${at}: ${f} has quoted words, which an image model will draw as text. Describe the picture only`);
    }
  }
  const named = list.filter((l) => CUT_PAPER.test(`${l?.name} ${l?.style}`));
  if (named.length > 1 && !CUT_PAPER.test(house ?? '')) out.push('at most one look may be cut paper; give the others a different material');
  const shared = bag(house);
  const own = (s) => new Set([...bag(s)].filter((w) => !shared.has(w)));
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = own(list[i]?.style), b = own(list[j]?.style);
    const same = [...a].filter((w) => b.has(w)).length / Math.max(1, Math.min(a.size, b.size));
    if (same > 0.6 || String(list[i]?.name).toLowerCase() === String(list[j]?.name).toLowerCase()) {
      out.push(`looks ${list[i]?.conceptId} and ${list[j]?.conceptId} are too alike: give each concept its own ${house ? 'setting, light and palette within the house look' : 'material, light and palette'}`);
    }
  }
  return out;
}

function briefText(run, ids) {
  const pool = run.json('pool.json');
  const cards = Array.isArray(pool) ? pool : pool.cards ?? [];
  const brief = run.exists('brief.json') ? run.json('brief.json') : {};
  const concepts = ids.map((id) => {
    const c = cards.find((x) => x.id === id) ?? {};
    return `### ${id}: ${c.title ?? ''}\n- logline: ${c.logline ?? ''}\n- world: ${c.world ?? ''}\n- device: ${c.device ?? ''}\n- hook: ${c.hook ?? ''}\n- peak: ${c.peak ?? ''}\n- end: ${c.end ?? ''}`;
  });
  const house = runLook(run);
  const houseText = house ? `
## The creator's house look

The creator asked for this look on every video: ${house}

All three looks follow it. Each still fits its own concept's world, and the three differ in setting, light and palette, so the viewer gets three real choices. Where a rule below asks for a different material, vary the material inside the house look, for example painted resin, clay or carved wood.
` : '';
  return `# Look for the top three concepts

You are the art director of a vertical explainer video (9:16, about 45 seconds). The judge picked three concepts. Design the look of each one, so the viewer can see three real choices.

Topic: ${brief.topic ?? ''}
Proposition: ${brief.proposition ?? ''}

${concepts.join('\n\n')}

## What to write

For each concept, one entry with these fields.

- \`conceptId\`: the id above.
- \`name\`: the look in a few words, for example "linocut on kraft" or "tilt-shift clay diorama".
- \`style\`: 50 to 110 words, pasted as is into every image prompt, so it must stand alone. Say the material, how it is lit, the palette in words, the texture and finish, the camera feel, and what it must NOT look like. It must fit this concept's own world, not the topic in general.
- \`palette\`: 4 to 6 hex colours, background first, accent last.
- \`font\`: one Google Fonts family for on-screen labels that suits the look, spelled exactly. Free families only.
- \`peak\`, \`hook\`, \`end\`: an image prompt for each frame, 25 to 70 words. Describe the picture only: subject, what is where, the camera, the light. Make the frame readable on a phone at a glance. The hook stops a scroll in the first second. The peak is the one frame the concept is built around. The end lands the idea. Do not repeat the style text. Draw nothing as text: no sign, label, number, or quoted words in any prompt.
${houseText}
## Rules

- The three looks must differ in material, light and palette. A viewer who sees the three frames side by side must not think they are the same artist.
- At most one look may be cut paper. Do not default to it. Look at the concept's world and ask what real material or print process belongs there.
- Avoid the generic AI look: glossy 3D render, teal and orange, neon gradients on black, plastic smooth skin, floating particles everywhere, a centred hero under a spotlight, symmetrical stock composition.
- Prefer a physical, handmade or documentary feel with visible texture and honest imperfection, or a bold printed graphic look with limited inks. Pick what the concept deserves.
- Keep the top 18 percent and the bottom 22 percent of every frame calm. Code adds captions there.
- The same look must work for 8 to 14 different shots, so choose a style that can show people, objects, places and diagrams.

## Output

Write \`${run.path('look.json')}\` as JSON: \`{ "looks": [ ...three entries in the judge's rank order... ] }\`. Write nothing else. Read \`${run.path('judge.json')}\` and \`${run.path('pool.json')}\` if you need more of a concept.
`;
}

export default function look() {
  return {
    id: 'look',
    kind: 'agent',
    version: 1,
    inputs: () => ['judge.json', 'pool.json', 'brief.json', RUN_HOUSE],
    outputs: () => ['look.json'],
    tasks(run) {
      return [{ id: 'look', brief: briefText(run, topIds(run.json('judge.json'))), out: [run.path('look.json')], tier: 'best', web: false }];
    },
    gate(run) {
      if (!run.exists('look.json')) return ['look.json is missing'];
      try {
        return lookReasons(run.json('look.json'), topIds(run.json('judge.json')), runLook(run));
      } catch {
        return ['look.json is not valid JSON'];
      }
    },
  };
}
