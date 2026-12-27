// Script stage. A writer task makes script.json for the picked concept, then a cold reader task makes listen.json:
// a smart viewer who knows nothing hears only the spoken lines and says what they understood. The gate is the checks in
// scripts/gates/facts.mjs, then the reader's verdict. A script that fails its own checks never reaches the reader.
import { LENGTH, LINES, PACE, checkScript } from '../gates/facts.mjs';
import { script as validateScript } from '../run/validate.mjs';

const seconds = (n) => `${Math.round(n)} s`;

/** Words that fill `total` seconds in `lines` lines, at the pace of the voice. */
const wordsFor = (total, lines, lang) =>
  Math.round((total - PACE.leadSeconds - PACE.gapSeconds * (lines - 1) - PACE.tailSeconds) * (PACE[lang] ?? PACE.en).wps);

/** About one line per 4.5 s is the usual rhythm of a script. */
const budget = (total, lang) => wordsFor(total, Math.max(8, Math.round(total / 4.5)), lang);

function brief(run) {
  const b = run.json('brief.json');
  const ledger = run.json('ledger.json');
  const id = run.json('pick.json').conceptId;
  const card = run.json('pool.json').find((c) => c.id === id);
  if (!card) throw new Error(`pick.json names ${id}, which is not in pool.json`);
  const facts = ledger.facts.map((f) => `- ${f.id} (${f.confidence}${ledger.mustSay.includes(f.id) ? ', MUST SAY' : ''}): ${f.claim}`).join('\n');
  const views = ledger.views.map((v) => `- ${v.who}: ${v.position}`).join('\n');
  return `# Write the voiceover script

You write the words a narrator will say over a vertical explainer video. The picture is already decided by the concept below. Your words serve that picture. Write for the ear, not the page. The viewer is a stranger scrolling a feed. They know nothing about this topic and they will hear each line once. A later step plays your words to a cold reader and asks what they understood, so a script that only looks clever fails.

## The video

- Topic: ${b.topic}
- Audience: ${b.audience}
- What the viewer must leave with: ${b.proposition}
- Angle: ${b.angle}
- Length guide from the brief: about ${seconds(b.seconds)}. It is a guide only, see Length below.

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

## Length

Write as long as the explanation needs and no longer. No padding, no repeating yourself to fill time. A simple claim takes 30 to 45 s. A claim with a twist, a comparison, or a metaphor that has to be explained out loud takes more. Typical is 45 to 70 s. A viewer scrolling a feed leaves a long video, so cut every line the claim does not need. The hard ceiling is ${LENGTH.max} s and the floor is ${LENGTH.min} s. The brief's number is not a target, nobody checks you against it.

The voice speaks about ${PACE.en.wps} words a second, plus a pause between lines. Word budget: ${budget(45, b.lang)} words is about 45 s, ${budget(70, b.lang)} words is about 70 s, and ${budget(LENGTH.max, b.lang)} words is the ${LENGTH.max} s ceiling. Count your words.

## Shape of the story

- Line 1 is the hook. It is spoken in the first 3 seconds, so at most 9 words. It states a stake or asks a sharp question for THIS viewer: their vote, their money, their time, their safety. It is not a news recap and not a correction of the news. It still makes the concept's hook frame make sense with the sound off or on. Never start with a greeting or "did you know".
- By the end of line 2, about 5 s in, the viewer knows what this video will explain. That is the promise.
- Map the metaphor out loud, once, early, in plain words: "Think of each state as a child, its seats as a sweater, and the old count as the pattern." Then use it. Never rely on the viewer decoding the picture alone.
- Say the real-world consequence plainly at least once, in words with no metaphor in them: who is affected, and how, in terms of their life.
- Use at most 3 spoken numbers in the whole script. The MUST SAY facts below must still be stated, so if the MUST SAY facts alone have more than 3 numbers, state only those. Prefer meaning over numbers: "far more people", not a count, when the count is not the point.
- Do not repeat a content word in two lines that sit next to each other. "...fifty per cent more seats." followed by "More seats. Sounds like more say." is the mistake. The one exception is a deliberate echo of line 1 in the second-last line.
- The second-last line lands the proposition. It may echo line 1.
- The last line is the call to action. It is generic, with no account name. It asks the viewer to follow for more explainers and to share with one specific kind of person who cares about this topic, for example "Follow for more explainers like this, and share it with someone who votes." Adapt the "someone who ..." to the topic. It states no fact, so its factIds is an empty list.

## Rules

- ${LINES.min} to ${LINES.max} lines, each one idea. Each line becomes one beat of the picture, so a line is one thing to show. About one line for every 4 to 5 s is right. A sentence has at most 16 words and a line at most 22.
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

/** The brief for the cold reader. It holds the spoken lines and nothing else, so the reader knows what a stranger knows. */
function listenBrief(run) {
  const lines = run.json('script.json').lines.map((l) => `${l.id}: ${l.text}`).join('\n');
  return `# Watch a video cold

You are a smart viewer scrolling a feed. You know nothing about the topic of this video and you have no other context. Below is everything the narrator says, in order, one line at a time. You hear each line once and you cannot look anything up. Judge only what the words let you understand. If a line only makes sense to someone who already knew the topic, it is confusing.

## What the narrator says

${lines}

## What to write

Write listen.json as JSON with exactly these keys:

\`\`\`json
{ "message": "one sentence: what this video says",
  "stake": "one sentence: who is affected and how, or \"unclear\"",
  "metaphor": "what the picture or comparison in the words stands for, or \"unclear\"",
  "confusing": [ { "line": "l3", "why": "what you could not follow, or what you had to guess" } ],
  "clarity": 4 }
\`\`\`

- \`message\` is what you took away, in your own words, not a guess at what the writer meant.
- \`stake\` is why you, or someone like you, should care. If the words never say who is affected and how, write "unclear".
- \`metaphor\` is what the comparison stands for. If the words never say what each part of the comparison is, or there is a comparison you could not decode, write "unclear".
- \`confusing\` lists every line where you got lost, hit a word or a number you did not understand, or had to guess. An empty list means you followed every line.
- \`clarity\` is a whole number from 1 to 5. 5 means you understood it fully on one hearing. 4 means you understood it and a line or two was slightly rough. 3 or lower means you would have scrolled on, confused.

Be honest and strict, as a first-time viewer would be. Do not be kind to the writer. A script that you understood only because you worked hard at it is a 3.
`;
}

/** Reasons the script fails its own checks, [] when it is sound. Also used to decide whether a cold reader is worth asking. */
export function scriptReasons(run) {
  let script;
  try { script = run.json('script.json'); } catch (e) { return [`script.json is not valid JSON: ${e.message}`]; }
  const ledger = run.json('ledger.json');
  return [...new Set([...validateScript(script, { ledger }), ...checkScript({ script, ledger, brief: run.json('brief.json') })])];
}

const isUnclear = (v) => /^\s*unclear\b\.?\s*$/i.test(v);

/** Reasons the cold reader's listen.json fails the script, [] when the reader understood it. */
export function listenReasons(listen) {
  if (!listen || typeof listen !== 'object' || Array.isArray(listen)) return ['listen.json must be a JSON object'];
  const shape = [];
  for (const k of ['message', 'stake', 'metaphor']) if (typeof listen[k] !== 'string' || !listen[k].trim()) shape.push(`listen.json: ${k} must be a non-empty string`);
  if (!Number.isInteger(listen.clarity) || listen.clarity < 1 || listen.clarity > 5) shape.push('listen.json: clarity must be a whole number from 1 to 5');
  if (!Array.isArray(listen.confusing)) shape.push('listen.json: confusing must be a list');
  else listen.confusing.forEach((c, i) => {
    if (typeof c?.line !== 'string' || typeof c?.why !== 'string') shape.push(`listen.json: confusing[${i}] must be { "line": "l3", "why": "..." }`);
  });
  if (shape.length) return shape;

  const reasons = [];
  const heard = `A cold viewer who heard only the lines understood the video as "${listen.message.trim()}", saw the stake as "${listen.stake.trim()}", and took the metaphor to mean "${listen.metaphor.trim()}". Clarity ${listen.clarity} of 5.`;
  if (listen.clarity < 4) reasons.push(`${heard} A clarity of 4 or more is needed. Rewrite so a stranger gets it on one hearing`);
  if (isUnclear(listen.stake)) reasons.push(`${listen.clarity >= 4 ? heard + ' ' : ''}The cold viewer could not tell what is at stake for them. Say plainly, with no metaphor, who is affected and how, in your own words`);
  if (isUnclear(listen.metaphor)) reasons.push(`${listen.clarity >= 4 ? heard + ' ' : ''}The cold viewer could not tell what the metaphor stands for. Say out loud, once and early, what each part of the comparison is`);
  // Every reader nitpicks a line or two. Confusions block only a script that failed above, as the list of what to fix.
  if (reasons.length) for (const c of listen.confusing) reasons.push(`The cold viewer was confused at ${c.line}: ${c.why.trim()}. Rewrite that line, or the lines before it, so it needs no outside knowledge`);
  return reasons;
}

export default () => ({
  id: 'script',
  kind: 'agent',
  version: 2,
  inputs: () => ['brief.json', 'ledger.json', 'pick.json', 'pool.json'],
  outputs: () => ['script.json', 'listen.json'],
  tasks(run) {
    if (!run.exists('script.json')) return [{ id: 'script', brief: brief(run), out: ['script.json'], tier: 'best' }];
    // A script that fails its own checks goes back to the writer first. The reader would only waste a run on it.
    if (!run.exists('listen.json') && !scriptReasons(run).length) return [{ id: 'listen', brief: listenBrief(run), out: ['listen.json'], tier: 'best', retry: false }];
    return [];
  },
  run(run) {
    // The runner wants every output before it runs the gate. For a script that failed its checks no reader was asked,
    // so a note stands in for listen.json and the gate reports the script's own reasons. Both files go to .stale together.
    if (run.exists('script.json') && !run.exists('listen.json') && scriptReasons(run).length) {
      run.write('listen.json', { skipped: 'the script failed its own checks, so no cold reader was asked' });
    }
  },
  gate(run) {
    const reasons = scriptReasons(run);
    if (reasons.length) return reasons;
    let listen;
    try { listen = run.json('listen.json'); } catch (e) { return [`listen.json is not valid JSON: ${e.message}`]; }
    return listenReasons(listen);
  },
});
