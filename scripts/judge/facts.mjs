// The fact gate. Code, not a model, checks that every number in a concept card
// appears in the ledger facts the card cites.

const SCALES = {
  lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5,
  crore: 1e7, crores: 1e7, cr: 1e7,
  thousand: 1e3, k: 1e3, hundred: 1e2,
  million: 1e6, mn: 1e6, billion: 1e9, bn: 1e9, trillion: 1e12,
};

// A number followed by one of these is a storyboard detail, not a claim about the world.
const NOT_A_CLAIM_AFTER = new Set([
  's', 'sec', 'secs', 'second', 'seconds', 'ms', 'fps',
  'frame', 'frames', 'shot', 'shots', 'scene', 'scenes', 'beat', 'beats',
  'panel', 'panels', 'layer', 'layers', 'pose', 'poses', 'cut', 'cuts',
  'step', 'steps', 'am', 'pm', 'd',
]);
const NOT_A_CLAIM_BEFORE = /\b(?:shot|scene|frame|step|beat|panel|layer|pose|cut|slide)s?\s*#?$/i;

const WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90,
};
const WORD_RE = new RegExp(
  `\\b((?:${Object.keys(WORDS).join('|')})(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?)\\s+(lakh|lakhs|crore|crores|million|billion|thousand|hundred)\\b`,
  'gi',
);

// Digits 0 to 2 stay free because the words "one" and "two" are free ("1 MP", "2 s hold").
const FREE_DIGITS = new Set([0, 1, 2]);

const NUM_RE = /(?<![\w.])(\d{1,3}(?:,\d{2,3})+|\d+)(\.\d+)?/g;

/**
 * Numbers a reader would take as claims.
 * `strict: false` keeps every number, which is what we want from a ledger.
 * @returns {{ text: string, values: number[] }[]}
 */
export function numbersIn(text, { strict = true } = {}) {
  const src = String(text ?? '');
  const out = [];
  const toks = [];
  for (const m of src.matchAll(NUM_RE)) {
    const raw = Number(m[1].replace(/,/g, '') + (m[2] ?? ''));
    const start = m.index;
    const end = start + m[0].length;
    const after = src.slice(end);
    const suffix = /^\s{0,1}[-–]?\s{0,1}([A-Za-z]+)/.exec(after)?.[1]?.toLowerCase() ?? '';
    const glued = /^[%]/.test(after) ? '%' : suffix;
    toks.push({ start, end, raw, suffix: glued });
  }
  toks.forEach((t, i) => {
    const before = src.slice(0, t.start);
    const after = src.slice(t.end);
    if (strict) {
      if (/\($/.test(before) && /^\)/.test(after)) return; // "(2)" step marker
      if (/(^|\n)\s*$/.test(before) && /^[.)]\s/.test(after)) return; // "2. " list marker
      if (/\d:$/.test(before) || /^:\d/.test(after)) return; // 9:16, 5:30
      if (/\d\/$/.test(before) || /^\/\d/.test(after)) return; // 1/3 fractions are not checked
      if (/^\s{0,1}[ap]\.m\b/i.test(after)) return; // a.m., p.m.
      if (NOT_A_CLAIM_BEFORE.test(before)) return;
      if (NOT_A_CLAIM_AFTER.has(t.suffix) && t.raw < 1000) return; // "1970s" is a decade, so it stays
      if (FREE_DIGITS.has(t.raw) && !Object.hasOwn(SCALES, t.suffix)) return;
    }
    const scale = Object.hasOwn(SCALES, t.suffix) ? SCALES[t.suffix] : undefined;
    const values = scale ? [t.raw * scale] : [t.raw];
    const next = toks[i + 1];
    if (!scale && next && Object.hasOwn(SCALES, next.suffix) && /^\s*(?:-|–|—|to|or)\s*$/.test(src.slice(t.end, next.start))) {
      values.push(t.raw * SCALES[next.suffix]); // "12 to 22 lakh"
    }
    const shown = src.slice(t.start, t.end) + (scale || t.suffix === '%' ? ` ${t.suffix}` : '');
    out.push({ text: shown.trim(), values });
  });
  for (const m of src.matchAll(WORD_RE)) {
    const parts = m[1].toLowerCase().split(/[- ]/);
    const n = parts.reduce((s, p) => s + WORDS[p], 0);
    out.push({ text: m[0], values: [n * SCALES[m[2].toLowerCase()]] });
  }
  return out;
}

const same = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/** @returns {number[]} every number value a fact states, in claim and numbers */
export function factValues(fact) {
  const texts = [fact.claim ?? '', ...(fact.numbers ?? []).map(String)];
  return texts.flatMap((t) => numbersIn(t, { strict: false }).flatMap((n) => n.values));
}

const FIELDS = ['title', 'logline', 'proposition', 'world', 'device', 'hook', 'peak', 'end', 'whyNotCliche'];

/**
 * @param {object} card a concept card
 * @param {{ facts: { id: string }[] }} ledger
 * @returns {{ field: string, text: string, hint: string }[]} problems, empty when the card passes
 */
export function checkCard(card, ledger) {
  const byId = new Map(ledger.facts.map((f) => [f.id, f]));
  const cited = (card.factIds ?? []).filter((id) => byId.has(id));
  const allowed = cited.flatMap((id) => factValues(byId.get(id)));
  const problems = [];
  for (const id of card.factIds ?? []) {
    if (!byId.has(id)) problems.push({ field: 'factIds', text: id, hint: `${id} is not in the ledger` });
  }
  for (const field of FIELDS) {
    for (const n of numbersIn(card[field])) {
      if (n.values.some((v) => allowed.some((a) => same(a, v)))) continue;
      const elsewhere = ledger.facts
        .filter((f) => !cited.includes(f.id) && factValues(f).some((a) => n.values.some((v) => same(a, v))))
        .map((f) => f.id);
      const hint = elsewhere.length
        ? `cite ${elsewhere.join(' or ')}, or remove the number`
        : `no ledger fact has it, so remove it`;
      problems.push({ field, text: n.text, hint });
    }
  }
  return problems;
}

/** One line per problem, for gate reasons and kill notes. */
export function describe(problems) {
  return problems.map((p) => (p.field === 'factIds' ? p.hint : `"${p.text}" in ${p.field} is not in the cited facts (${p.hint})`));
}
