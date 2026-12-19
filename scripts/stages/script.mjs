// Script stage. One agent task writes script.json for the picked concept. The gate is scripts/gates/facts.mjs.
import { PACE, checkScript } from '../gates/facts.mjs';
import { script as validateScript } from '../run/validate.mjs';

const seconds = (n) => `${Math.round(n)} s`;

/** Words that fill `total` seconds in `lines` lines, at the pace of the voice. */
const wordsFor = (total, lines, lang) =>
  Math.round((total - PACE.leadSeconds - PACE.gapSeconds * (lines - 1) - PACE.tailSeconds) * (PACE[lang] ?? PACE.en).wps);

function brief(run) {
  const b = run.json('brief.json');
  const ledger = run.json('ledger.json');
  const id = run.json('pick.json').conceptId;
  const card = run.json('pool.json').find((c) => c.id === id);
  if (!card) throw new Error(`pick.json names ${id}, which is not in pool.json`);
  const lo = wordsFor(b.seconds * 0.95, 12, b.lang), hi = wordsFor(b.seconds * 1.05, 12, b.lang);
  const facts = ledger.facts.map((f) => `- ${f.id} (${f.confidence}${ledger.mustSay.includes(f.id) ? ', MUST SAY' : ''}): ${f.claim}`).join('\n');
  const views = ledger.views.map((v) => `- ${v.who}: ${v.position}`).join('\n');
  return `# Write the voiceover script

You write the words a narrator will say over a ${seconds(b.seconds)} vertical explainer video. The picture is already decided by the concept below. Your words serve that picture. Write for the ear, not the page.

## The video

- Topic: ${b.topic}
- Audience: ${b.audience}
- What the viewer must leave with: ${b.proposition}
- Angle: ${b.angle}

## The concept to serve

- Title: ${card.title}
- Logline: ${card.logline}
- World: ${card.world}
- Device: ${card.device}
- Hook, the first two seconds: ${card.hook}
- Peak, the biggest moment: ${card.peak}
- End, which echoes the hook: ${card.end}

## The facts you may state

Every number and every named claim in the script must come from this list. Do not add a fact, a number, a name, or a date that is not here.

${facts}

Views that disagree, if you need balance:

${views || '- none'}

## Rules

- 8 to 16 lines, each one idea, about 12 lines is right. Each line becomes one beat of the picture, so a line is one thing to show.
- Total about ${lo} to ${hi} words in all, so the voice lasts ${seconds(b.seconds)}. Count them. A sentence has at most 16 words and a line at most 22.
- Line 1 is the hook. It makes the concept's hook frame make sense with the sound off or on, and it holds a question or a surprise. Never start with a greeting or "did you know".
- The last line echoes a word or an image from line 1, and leaves the viewer with the proposition.
- Spell numbers as they are spoken: "five hundred forty three", "ten lakh", "nineteen seventy one". The picture shows the digits.
- A MUST SAY fact is stated in a line with its number, and that line lists its id in factIds.
- Every line lists in factIds each fact it states. A line that states no fact has an empty list. A number in a line that is not in a cited fact fails the check.
- A medium confidence fact is attributed or hedged in the same line: "about", "roughly", or who says it.
- Plain full stops and commas only. No dashes, ellipses, brackets, quotes in marks, emoji, hashtags, or stage directions in the text. A voice reads them badly.
- Short words, active verbs, and a specific image in preference to an abstraction. No filler, no "in conclusion", no "let that sink in".
- delivery is a note to the voice actor, 12 words or fewer: pace, mood, or a pause. Vary it across the video.
- caption is the post caption for Instagram, one or two sentences, with no hashtags.

## Shape of script.json

\`\`\`json
{ "title": "short title",
  "lines": [ { "id": "l1", "text": "what the voice says", "factIds": ["F1"], "delivery": "flat, almost amused" } ],
  "caption": "post caption" }
\`\`\`

Line ids run l1, l2, l3 in order.
`;
}

export default () => ({
  id: 'script',
  kind: 'agent',
  version: 1,
  inputs: () => ['brief.json', 'ledger.json', 'pick.json', 'pool.json'],
  outputs: () => ['script.json'],
  tasks: (run) => [{ id: 'script', brief: brief(run), out: ['script.json'], tier: 'best' }],
  gate(run) {
    let script;
    try { script = run.json('script.json'); } catch (e) { return [`script.json is not valid JSON: ${e.message}`]; }
    const ledger = run.json('ledger.json');
    return [...new Set([...validateScript(script, { ledger }), ...checkScript({ script, ledger, brief: run.json('brief.json') })])];
  },
});
