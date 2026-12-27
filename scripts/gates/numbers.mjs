// Finds the numbers a spoken line states: digits, number words, years, days of a month.
// Every number comes back as a plain value with its magnitude applied, so "twenty-two lakh",
// "22 lakh", "2.2 million" and "2200000" are the same number.

const UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const MAGNITUDE = { hundred: 100, thousand: 1e3, lakh: 1e5, lakhs: 1e5, crore: 1e7, crores: 1e7, million: 1e6, millions: 1e6, billion: 1e9, billions: 1e9 };
const ORDINALS = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17,
  eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30,
};
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH_ABBR = { jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
// Hindi and Gujarati magnitudes. ड़ and क़ come both precomposed and as letter plus nukta, because translators write either.
const INDIC_MAGNITUDE = {
  'लाख': 1e5, 'करोड\u095C': 1e7, 'करोड\u093C': 1e7, 'करोड': 1e7, 'हज\u093Cार': 1e3, 'हजार': 1e3, 'अरब': 1e9,
  'લાખ': 1e5, 'કરોડ': 1e7, 'હજાર': 1e3, 'અબજ': 1e9,
};
const INDIC_HUNDRED = ['सौ', 'સો'];
const INDIC_BIG = ['लाख', 'करोड\u095C', 'करोड\u093C', 'करोड', 'अरब', 'લાખ', 'કરોડ', 'અબજ'];
const INDIC_HEDGES = ['करीब', 'क\u0958रीब', 'क\u093Cरीब', 'लगभग', 'तकरीबन', 'आसपास', 'લગભગ', 'આશરે', 'અંદાજે'];
const HEDGES = new Set(['about', 'around', 'nearly', 'almost', 'roughly', 'approximately', 'over', 'under', 'estimated', 'some', 'close', 'than', ...INDIC_HEDGES]);

const WORD_VALUE = new Map();
UNITS.forEach((w, i) => WORD_VALUE.set(w, { kind: 'unit', value: i }));
TENS.forEach((w, i) => { if (w) WORD_VALUE.set(w, { kind: 'tens', value: i * 10 }); });
Object.assign(MAGNITUDE, INDIC_MAGNITUDE);
for (const w of INDIC_HUNDRED) MAGNITUDE[w] = 100;
for (const [w, v] of Object.entries(MAGNITUDE)) WORD_VALUE.set(w, { kind: w === 'hundred' || INDIC_HUNDRED.includes(w) ? 'hundred' : 'mag', value: v });
WORD_VALUE.set('oh', { kind: 'oh', value: 0 });

const DIGIT_ZEROS = [0x966, 0xae6];
/** Maps Devanagari and Gujarati digits to ASCII digits, keeping string length. */
export function asciiDigits(text) {
  let out = '';
  for (const ch of text) {
    const code = ch.codePointAt(0);
    const zero = DIGIT_ZEROS.find((z) => code >= z && code < z + 10);
    out += zero ? String(code - zero) : ch;
  }
  return out;
}

/** Month number of a word, 0 when it is not a month. "may" and "march" count only when capitalised. */
export function monthOf(word) {
  const w = word.toLowerCase();
  if ((w === 'may' || w === 'march') && word[0] !== 'M') return 0;
  const full = MONTHS.indexOf(w);
  return full >= 0 ? full + 1 : MONTH_ABBR[w] ?? 0;
}

const TOKEN = /\d+(?:,\d+)*(?:\.\d+)?%?|[\p{L}\p{M}]+(?:['’][\p{L}]+)?/gu;

function tokenize(text) {
  const tokens = [];
  for (const m of text.matchAll(TOKEN)) {
    const prev = tokens.at(-1);
    const between = prev ? text.slice(prev.end, m.index) : '';
    tokens.push({ raw: m[0], lower: m[0].toLowerCase(), start: m.index, end: m.index + m[0].length, brk: /[.,;:!?()\u2014\u2013\u2026\n]/.test(between) });
  }
  return tokens;
}

/** Splits a run of number words into cardinal groups. A group ends where the next word cannot continue it. */
function parseRun(words) {
  const groups = [];
  let total = 0, current = 0, last = null;
  const flush = () => { if (last) groups.push(total + current); total = 0; current = 0; last = null; };
  for (const w of words) {
    const t = WORD_VALUE.get(w);
    const breaks =
      (t.kind === 'unit' && (last === 'unit' || (last === 'tens' && (t.value === 0 || t.value >= 10)))) ||
      (t.kind === 'tens' && (last === 'unit' || last === 'tens'));
    if (breaks) flush();
    if (t.kind === 'hundred') { current = (current || 1) * 100; last = 'hundred'; }
    else if (t.kind === 'mag') { total += (current || 1) * t.value; current = 0; last = 'mag'; }
    else { current += t.value; last = t.kind; }
  }
  flush();
  return groups;
}

/** Two two-digit groups in a row read as a year: nineteen seventy-one is 1971. */
function readGroups(groups) {
  if (groups.length === 2 && groups[0] >= 10 && groups[0] <= 99 && groups[1] <= 99) return [groups[0] * 100 + groups[1]];
  return groups;
}

/**
 * @typedef {{ text: string, value: number, form: 'digits'|'words', start: number, end: number,
 *   hedged: boolean, incidental: boolean, day?: boolean, month?: number }} Num
 */

const BIG = new Set(['lakh', 'lakhs', 'crore', 'crores', 'million', 'millions', 'billion', 'billions', ...INDIC_BIG]);

/**
 * Every number a line states, in order. `incidental` marks small spelled-out counts such as "one MP".
 * With `splitBig`, lakh, crore, million and billion stay separate words, as a speech recogniser writes them.
 */
export function extractNumbers(input, { splitBig = false } = {}) {
  const text = asciiDigits(input);
  const tokens = tokenize(text);
  const found = [];
  const hedgedBefore = (i) => {
    for (let k = i - 1; k >= Math.max(0, i - 3); k--) {
      if (tokens[k + 1].brk) return false;
      if (HEDGES.has(tokens[k].lower)) return true;
    }
    return false;
  };
  const isMag = (w) => w in MAGNITUDE && !(splitBig && BIG.has(w));
  const isWord = (w) => WORD_VALUE.has(w) && !(splitBig && BIG.has(w));
  const add = (n) => found.push({ hedged: false, incidental: false, ...n });
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    const next = tokens[i + 1];
    if (/^\d/.test(t.raw)) {
      let value = Number(t.raw.replace(/[,%]/g, ''));
      let last = i;
      if (next && !next.brk && isMag(next.lower)) { value *= MAGNITUDE[next.lower]; last = i + 1; }
      add({ text: text.slice(t.start, tokens[last].end), value, form: 'digits', start: t.start, end: tokens[last].end, hedged: hedgedBefore(i), first: i, last });
      i = last + 1;
    } else if (isWord(t.lower) && t.lower !== 'oh') {
      let j = i;
      for (;;) {
        const n = tokens[j + 1];
        if (!n || n.brk) break;
        if (isWord(n.lower)) j++;
        else if (n.lower === 'and' && (WORD_VALUE.get(tokens[j].lower).kind === 'hundred' || isMag(tokens[j].lower)) && isWord(tokens[j + 2]?.lower)) j += 2;
        else break;
      }
      const run = tokens.slice(i, j + 1).map((x) => x.lower).filter((w) => w !== 'and');
      const hedged = hedgedBefore(i);
      const groups = readGroups(parseRun(run));
      // "three point two eight" is 3.28: digit words after "point", then an optional magnitude.
      const dec = decimalAfter(tokens, j, isMag);
      if (dec) {
        const whole = groups.pop();
        for (const value of groups) add({ text: text.slice(t.start, tokens[j].end), value, form: 'words', start: t.start, end: tokens[j].end, hedged, incidental: false, first: i, last: j });
        const end = tokens[dec.last].end;
        add({ text: text.slice(t.start, end), value: Number(`${whole}.${dec.digits}`) * dec.scale, form: 'words', start: t.start, end, hedged, incidental: false, first: i, last: dec.last });
        i = dec.last + 1;
        continue;
      }
      for (const value of groups) {
        add({ text: text.slice(t.start, tokens[j].end), value, form: 'words', start: t.start, end: tokens[j].end, hedged, incidental: value <= 10 && !run.some(isMag), first: i, last: j });
      }
      i = j + 1;
    } else if ((t.lower === 'a' || t.lower === 'an') && next && !next.brk && isMag(next.lower)) {
      add({ text: text.slice(t.start, next.end), value: MAGNITUDE[next.lower], form: 'words', start: t.start, end: next.end, hedged: hedgedBefore(i), first: i, last: i + 1 });
      i += 2;
    } else i++;
  }
  markDays(tokens, found);
  return found.map(({ first: _f, last: _l, ...n }) => n);
}

/** The digits spoken after "point" at token `j + 1`, as in "three point two eight", or null. */
function decimalAfter(tokens, j, isMag) {
  const point = tokens[j + 1];
  if (!point || point.brk || point.lower !== 'point') return null;
  let digits = '';
  let k = j + 2;
  for (; k < tokens.length && !tokens[k].brk; k++) {
    const t = WORD_VALUE.get(tokens[k].lower);
    if (!t || !['unit', 'oh'].includes(t.kind) || t.value > 9) break;
    digits += t.value;
  }
  if (!digits) return null;
  const mag = tokens[k] && !tokens[k].brk && isMag(tokens[k].lower) ? tokens[k] : null;
  return { digits, last: mag ? k : k - 1, scale: mag ? MAGNITUDE[mag.lower] : 1 };
}

const SUFFIX = new Set(['st', 'nd', 'rd', 'th']);

/** A day of a month: "first of December", "3rd Dec", "December 3". Sets day and month on the number. */
function markDays(tokens, found) {
  const monthAround = (first, last) => {
    let k = last + 1;
    if (SUFFIX.has(tokens[k]?.lower)) k++;
    if (tokens[k]?.lower === 'of') k++;
    return monthOf(tokens[k]?.raw ?? '') || monthOf(tokens[first - 1]?.raw ?? '');
  };
  for (const [k, t] of tokens.entries()) {
    const ord = ORDINALS[t.lower];
    if (!ord) continue;
    const month = monthAround(k, k);
    if (!month) continue;
    const prev = found.find((n) => n.last === k - 1 && (n.value === 20 || n.value === 30) && ord < 10);
    if (prev) Object.assign(prev, { value: prev.value + ord, text: `${prev.text} ${t.raw}`, end: t.end, last: k, day: true, month, incidental: false });
    else found.push({ text: t.raw, value: ord, form: 'words', start: t.start, end: t.end, hedged: false, incidental: false, first: k, last: k, day: true, month });
  }
  for (const n of found) {
    if (n.day || n.value > 31 || n.value < 1) continue;
    const month = monthAround(n.first, n.last);
    if (month) { n.day = true; n.month = month; n.incidental = false; }
  }
  found.sort((a, b) => a.start - b.start);
}

/** Months named in a text, as numbers 1 to 12. */
export function monthsIn(input) {
  return [...new Set(tokenize(asciiDigits(input)).map((t) => monthOf(t.raw)).filter(Boolean))];
}
