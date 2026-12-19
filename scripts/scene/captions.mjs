const UNITS = new Set(
  ("lakh lakhs crore crores thousand hundred million billion trillion percent per% rupees dollars euros pounds " +
    "years year months days hours minutes seconds km kms metres meters miles kg kgs tonnes tons degrees seats " +
    "लाख करोड़ करोड हज़ार हजार सौ अरब प्रतिशत फीसदी फ़ीसदी रुपये रुपए साल किलोमीटर सीटें " +
    "લાખ કરોડ હજાર સો અબજ ટકા રૂપિયા વર્ષ કિલોમીટર બેઠકો").split(" "),
);
const NUMBER_WORDS = new Set(
  ("one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen " +
    "twenty thirty forty fifty sixty seventy eighty ninety half quarter " +
    "एक दो तीन चार पाँच पांच छह सात आठ नौ दस बारह बीस बाईस पचास એક બે ત્રણ ચાર પાંચ છ સાત આઠ નવ દસ બાર વીસ બાવીસ પચાસ").split(" "),
);
const bare = (w) => w.toLowerCase().replace(/^[^\p{L}\p{N}₹$€£]+|[^\p{L}\p{M}\p{N}%]+$/gu, "");
const closes = (w) => /[.!?।…]["'”’)]*$/u.test(w);
const pauses = (w) => /[,;:]["'”’)]*$/u.test(w);
const isNumber = (w) => /\p{N}$/u.test(bare(w)) || bare(w).split("-").every((p) => NUMBER_WORDS.has(p));
const isUnit = (w) => UNITS.has(bare(w));

function glued(a, b) {
  if (closes(a) || pauses(a)) return false;
  if (/^[₹$€£]$|^(rs|inr|usd)\.?$/i.test(a)) return true;
  if (isUnit(b) && (isNumber(a) || isUnit(a))) return true;
  return isNumber(a) && isNumber(b);
}

/** Short groups that follow the voice. A number and its unit always share a group. */
export function captionGroups(timing, { maxWords = 4, maxChars = 21, tail = 0.45 } = {}) {
  const groups = [];
  for (const line of timing.lines) {
    const atoms = [];
    for (const word of line.words) {
      const last = atoms.at(-1);
      if (last && glued(last.at(-1).w, word.w)) last.push(word);
      else atoms.push([word]);
    }
    const lineGroups = [];
    let open = null;
    for (const atom of atoms) {
      const size = (words) => words.map((w) => w.w).join(" ").length;
      const stop = open && (closes(open.at(-1).w) || (pauses(open.at(-1).w) && open.length > 1) || atom[0].s - open.at(-1).e > 0.45);
      if (!open || stop || open.length + atom.length > maxWords || size([...open, ...atom]) > maxChars) {
        open = [];
        lineGroups.push(open);
      }
      open.push(...atom);
    }
    groups.push(...lineGroups);
  }
  return groups.map((words, i) => {
    const next = groups[i + 1]?.[0].s ?? Infinity;
    const end = Math.min(next, words.at(-1).e + tail);
    return {
      start: words[0].s,
      end: Math.max(end, words[0].s + 0.1),
      words: words.map((w, k) => ({ w: w.w, s: w.s, e: Math.max(w.s + 0.06, Math.min(words[k + 1]?.s ?? end, w.e + 0.12)) })),
    };
  });
}
