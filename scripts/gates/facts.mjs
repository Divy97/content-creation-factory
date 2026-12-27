// Gate for script.json. Returns reasons, [] is a pass. Also a CLI: node facts.mjs <run dir>
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractNumbers, monthsIn } from './numbers.mjs';

/** Spoken pace of the TTS voices in words per second, measured on two real takes of Gemini 3.8 flash lite (3.0 and 3.2), and the gaps the mix adds. */
export const PACE = { en: { wps: 3.0 }, hi: { wps: 2.9 }, gu: { wps: 2.7 }, leadSeconds: 0.3, gapSeconds: 0.4, tailSeconds: 0.8 };
/** Lines a script may have. A 90 s script at about 3 s a line is 30 lines, so the top is 36. */
export const LINES = { min: 8, max: 36 };
/** Spoken seconds a script may last. The brief's `seconds` is only a guide. */
// A reel that runs past about a minute and a half loses its viewers. The approved reference video is 70 s.
export const LENGTH = { min: 25, max: 90 };
const MAX_HOOK_WORDS = 10;
const MAX_FREE_NUMBERS = 3;
const MAX_WORDS_PER_LINE = 22;
const MAX_WORDS_PER_SENTENCE = 16;
const NEAR = 0.1;

const ATTRIBUTION = /\b(about|around|nearly|almost|roughly|approximately|estimate[sd]?|estimates|says?|said|according to|reports?|reportedly|claims?|expects?|projects?|projected|calculat\w+|analysis|analysts?)\b/i;
// \b only knows ASCII letters, so the Hindi and Gujarati words are matched as plain substrings.
const ATTRIBUTION_INDIC = /करीब|क\u0958रीब|क\u093Cरीब|लगभग|तकरीबन|अनुमान|अनुसार|मुताबिक|के हिसाब से|विश्लेषक|कहते हैं|कहता है|कहती है|कहना है|આશરે|લગભગ|અંદાજ|અનુમાન|મુજબ|અનુસાર|વિશ્લેષક|કહે છે|કહેવું છે/u;
const HOSTILE = /[\u2026\u2014\u2013[\](){}<>*_#@]|\p{Extended_Pictographic}/u;
const STOP = new Set(['this', 'that', 'with', 'from', 'your', 'they', 'then', 'than', 'have', 'will', 'there', 'their', 'what', 'when', 'were', 'been', 'into', 'just', 'still', 'only', 'more', 'most', 'some', 'does', "doesn't", 'about']);

export const wordCount = (text) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/** Seconds the voice stage will make of these lines: speech at a natural pace plus the gaps. */
export function estimateSeconds(lines, lang = 'en') {
  const words = lines.reduce((n, l) => n + wordCount(l.text), 0);
  const wps = (PACE[lang] ?? PACE.en).wps;
  return PACE.leadSeconds + words / wps + PACE.gapSeconds * (lines.length - 1) + PACE.tailSeconds;
}

const same = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
const isYear = (v) => Number.isInteger(v) && v >= 1900 && v <= 2100;
const near = (a, b) => b !== 0 && a >= 100 && !isYear(a) && !isYear(b) && Math.abs(a - b) / b <= NEAR;

/** Numbers a fact states, taken from its `numbers` list and from the claim itself. */
function factNumbers(fact) {
  return [fact.claim ?? '', ...(fact.numbers ?? []).map(String)].flatMap((t) => extractNumbers(t)).map((n) => n.value);
}

function checkShape(script) {
  const reasons = [];
  const lines = script?.lines;
  if (!script || typeof script.title !== 'string' || !script.title.trim()) reasons.push('script.json needs a title');
  if (!script || typeof script.caption !== 'string' || !script.caption.trim()) reasons.push('script.json needs a caption for the post');
  if (!Array.isArray(lines)) return [...reasons, 'script.json needs a lines array'];
  if (lines.length < LINES.min || lines.length > LINES.max) reasons.push(`the script has ${lines.length} lines, it needs ${LINES.min} to ${LINES.max}`);
  const seen = new Set();
  for (const l of lines) {
    const id = l?.id ?? '?';
    if (typeof l?.id !== 'string' || !l.id) reasons.push('a line has no id');
    else if (seen.has(l.id)) reasons.push(`${id}: the id is used twice`);
    seen.add(l?.id);
    if (typeof l?.text !== 'string' || !l.text.trim()) { reasons.push(`${id}: the text is empty`); continue; }
    if (!Array.isArray(l.factIds) || l.factIds.some((f) => typeof f !== 'string')) reasons.push(`${id}: factIds must be a list of fact ids, empty when the line states no fact`);
    if (typeof l.delivery !== 'string' || !l.delivery.trim()) reasons.push(`${id}: it needs a delivery note, 12 words or fewer`);
    else if (wordCount(l.delivery) > 12) reasons.push(`${id}: the delivery note has ${wordCount(l.delivery)} words, 12 is the limit`);
    const hostile = l.text.match(HOSTILE);
    if (hostile) reasons.push(`${id}: the text has "${hostile[0]}", which a voice reads badly or skips. Use a full stop or a comma`);
    const n = wordCount(l.text);
    if (n > MAX_WORDS_PER_LINE) reasons.push(`${id}: ${n} words is too long for one idea, the limit is ${MAX_WORDS_PER_LINE}. Split it`);
    for (const sentence of l.text.split(/(?<=[.!?\u0964])\s+/)) {
      if (wordCount(sentence) > MAX_WORDS_PER_SENTENCE) reasons.push(`${id}: a sentence has ${wordCount(sentence)} words, the limit is ${MAX_WORDS_PER_SENTENCE}`);
    }
  }
  return reasons;
}

function checkFit(script, brief) {
  const lines = script?.lines;
  if (!Array.isArray(lines) || !lines.length) return [];
  const spoken = lines.filter((l) => typeof l?.text === 'string');
  const lang = brief?.lang ?? 'en';
  const est = estimateSeconds(spoken, lang);
  const words = spoken.reduce((n, l) => n + wordCount(l.text), 0);
  const wps = (PACE[lang] ?? PACE.en).wps;
  if (est > LENGTH.max) return [`the script is about ${est.toFixed(0)} s spoken, the ceiling is ${LENGTH.max} s. It has ${words} words. Cut at least ${Math.ceil((est - LENGTH.max) * wps)} words, the weakest explanation first`];
  if (est < LENGTH.min) return [`the script is about ${est.toFixed(0)} s spoken, the minimum is ${LENGTH.min} s. It has ${words} words. Add at least ${Math.ceil((LENGTH.min - est) * wps)} words of explanation, not filler`];
  return [];
}

const ADJACENT_STOP = new Set([...STOP, 'here', 'also', 'even', 'much', 'many', 'every', 'each', 'like', 'over', 'such', 'them', 'these', 'those', 'would', 'could', 'should', 'because', 'where', 'which', 'while', 'after', 'before', 'again', 'never', 'ever', 'being', 'make', 'makes', 'made', 'goes', 'going', 'come', 'comes', 'take', 'takes', 'same', 'other', 'another', 'back', 'down', 'away', 'once', 'says', 'said', 'does', 'done', 'very', 'really', 'follow', 'share', 'someone']);
const stem = (w) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
// Spoken numbers ("eight hundred fifty", "fifty per cent") and names ("Lok Sabha", "Rajya Sabha") may recur: the rule is about lazy wording.
const NUMBER_WORDS = new Set(['zero', 'three', 'four', 'five', 'seven', 'eight', 'nine', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety', 'hundred', 'thousand', 'lakh', 'lakhs', 'crore', 'crores', 'million', 'billion', 'cent', 'percent', 'half', 'third', 'quarter']);
const sentenceStart = (t, at) => /(^|[.!?]\s*)$/u.test(t.slice(0, at).trimEnd() + (at ? ' ' : '')) || !t.slice(0, at).trim();
const contentWords = (t) => new Set([...t.matchAll(/[\p{L}\p{M}]{4,}/gu)]
  .filter((m) => !/^\p{Lu}/u.test(m[0]) || sentenceStart(t, m.index))
  .map((m) => m[0].toLowerCase())
  .filter((w) => !ADJACENT_STOP.has(w) && !NUMBER_WORDS.has(w)).map(stem));

/** Story rules a code check can judge in English: the hook, the call to action, how many numbers, and repeated words. */
function checkStory(script, ledger, brief) {
  if ((brief?.lang ?? 'en') !== 'en') return [];
  const lines = script?.lines;
  if (!Array.isArray(lines) || lines.length < 2 || !lines.every((l) => typeof l?.text === 'string')) return [];
  const reasons = [];
  const last = lines.at(-1);

  const hook = wordCount(lines[0].text);
  if (hook > MAX_HOOK_WORDS) reasons.push(`${lines[0].id}: the hook has ${hook} words and is spoken in the first 3 seconds. Cut it to ${MAX_HOOK_WORDS} words or fewer, one stake or one sharp question for the viewer`);

  if (!/\bfollow/i.test(last.text) || !/\bshare/i.test(last.text)) {
    reasons.push(`${last.id}: the last line is the call to action. It must ask the viewer to follow for more explainers and to share with a specific kind of person, using the words "follow" and "share". For example: "Follow for more explainers like this, and share it with someone who votes."`);
  }
  if (Array.isArray(last.factIds) && last.factIds.length) reasons.push(`${last.id}: the call to action states no fact, so its factIds must be an empty list`);

  const facts = new Map((ledger?.facts ?? []).map((f) => [f.id, f]));
  const mustValues = (brief?.mustSay ?? ledger?.mustSay ?? []).flatMap((id) => (facts.has(id) ? factNumbers(facts.get(id)) : []));
  const spoken = new Map();
  for (const l of lines) {
    for (const n of extractNumbers(l.text)) {
      if (n.incidental) continue;
      const key = [...spoken.keys()].find((v) => same(v, n.value)) ?? n.value;
      if (!spoken.has(key)) spoken.set(key, { text: n.text, lines: [], must: mustValues.some((v) => same(v, n.value)) });
      spoken.get(key).lines.push(l.id);
    }
  }
  const mustCount = [...spoken.values()].filter((v) => v.must).length;
  const limit = Math.max(MAX_FREE_NUMBERS, mustCount);
  if (spoken.size > limit) {
    const extra = [...spoken.values()].filter((v) => !v.must);
    const all = [...spoken.values()].map((v) => `"${v.text}"`).join(', ');
    reasons.push(`the script speaks ${spoken.size} numbers (${all}) and the limit is ${limit}: the must-say numbers, and at most ${MAX_FREE_NUMBERS} in all. Say the meaning in plain words instead of ${extra.map((v) => `"${v.text}" (${[...new Set(v.lines)].join(', ')})`).join(', ')}, and drop its fact from factIds if no number is left`);
  }

  const first = contentWords(lines[0].text);
  for (let i = 0; i + 1 < lines.length; i++) {
    const a = contentWords(lines[i].text);
    const echo = i + 2 === lines.length - 1; // the second-last line may echo line 1 on purpose
    const shared = [...contentWords(lines[i + 1].text)].filter((w) => a.has(w) && !(echo && first.has(w)));
    if (shared.length) reasons.push(`${lines[i].id} and ${lines[i + 1].id} both use ${shared.map((w) => `"${w}"`).join(' and ')}. Reword one so no content word repeats in neighbouring lines, or merge the two lines`);
  }
  return reasons;
}

function checkFacts(script, ledger, brief) {
  const reasons = [];
  const lines = Array.isArray(script?.lines) ? script.lines.filter((l) => typeof l?.text === 'string') : [];
  const facts = new Map((ledger?.facts ?? []).map((f) => [f.id, f]));
  const values = new Map([...facts].map(([id, f]) => [id, factNumbers(f)]));
  const stated = new Set();

  for (const l of lines) {
    const cited = Array.isArray(l.factIds) ? l.factIds : [];
    for (const id of cited) {
      if (!facts.has(id)) reasons.push(`${l.id}: cites ${id}, which is not in the ledger`);
      else if (!['high', 'medium'].includes(facts.get(id).confidence)) reasons.push(`${l.id}: cites ${id}, whose confidence is "${facts.get(id).confidence}". Only high or medium facts may be spoken`);
    }
    const known = cited.filter((id) => facts.has(id));
    if (known.some((id) => facts.get(id).confidence === 'medium') && !(ATTRIBUTION.test(l.text) || ATTRIBUTION_INDIC.test(l.text))) {
      const id = known.find((x) => facts.get(x).confidence === 'medium');
      reasons.push(`${l.id}: cites ${id}, which is medium confidence, but does not attribute it. Name who says it, or hedge it with "about"`);
    }
    for (const n of extractNumbers(l.text)) {
      const label = `"${n.text}"`;
      const exact = known.filter((id) => values.get(id).some((v) => same(n.value, v)));
      if (exact.length) {
        if (n.day && !exact.some((id) => monthsIn(facts.get(id).claim ?? '').includes(n.month))) {
          reasons.push(`${l.id}: ${label} is a date in a month that ${exact.join(' and ')} does not name`);
        }
        exact.forEach((id) => stated.add(id));
        continue;
      }
      if (n.incidental) continue;
      const close = known.find((id) => values.get(id).some((v) => near(n.value, v)));
      if (close) {
        if (n.hedged) { stated.add(close); continue; }
        reasons.push(`${l.id}: ${label} is not exactly what ${close} says. Say the exact number, or round it with "about"`);
        continue;
      }
      const owner = [...facts.keys()].find((id) => !known.includes(id) && values.get(id).some((v) => same(n.value, v)));
      if (!cited.length) reasons.push(`${l.id}: states ${label} but cites no fact${owner ? `. ${owner} has that number` : ''}`);
      else if (owner) reasons.push(`${l.id}: states ${label}, which is a number of ${owner}. Add ${owner} to the line's factIds`);
      else reasons.push(`${l.id}: states ${label}, and no cited fact (${known.join(', ') || cited.join(', ')}) has that number`);
    }
  }

  const mustSay = brief?.mustSay ?? ledger?.mustSay ?? [];
  for (const id of mustSay) {
    const fact = facts.get(id);
    if (!fact) { reasons.push(`must-say ${id} is not in the ledger`); continue; }
    const citing = lines.filter((l) => Array.isArray(l.factIds) && l.factIds.includes(id));
    if (!citing.length) { reasons.push(`must-say fact ${id} (${fact.claim?.slice(0, 70)}) appears in no line`); continue; }
    if (values.get(id).length && !stated.has(id)) reasons.push(`must-say fact ${id} is cited by ${citing.map((l) => l.id).join(', ')} but no line says any of its numbers (${(fact.numbers ?? []).join(', ')})`);
  }
  return reasons;
}

/** All checks on a script. `ledger` and `brief` are the parsed ledger.json and brief.json. */
export function checkScript({ script, ledger, brief }) {
  return [...checkShape(script), ...checkFit(script, brief), ...checkStory(script, ledger, brief), ...checkFacts(script, ledger, brief)];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = resolve(process.argv[2] ?? '.');
  const read = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const reasons = checkScript({ script: read('script.json'), ledger: read('ledger.json'), brief: read('brief.json') });
  console.log(reasons.length ? reasons.map((r) => `- ${r}`).join('\n') : 'script ok');
  process.exit(reasons.length ? 1 : 0);
}
