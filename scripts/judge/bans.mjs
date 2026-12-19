// The ban list: the obvious version of a topic, listed by two isolated tasks.

/** @returns {string[]} the bullet items under the "Ban list" heading */
export function parseBans(md) {
  const m = /^#{1,4}\s*ban list\s*$/im.exec(md);
  if (!m) return [];
  const rest = md.slice(m.index + m[0].length);
  const stop = rest.search(/^#{1,4}\s/m);
  const section = stop < 0 ? rest : rest.slice(0, stop);
  return section
    .split('\n')
    .map((l) => /^\s*(?:[-*]|\d+[.)])\s+(.+?)\s*$/.exec(l)?.[1])
    .filter(Boolean)
    .map((s) => s.replace(/\*\*/g, '').trim());
}

const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Merge several ban lists into one, dropping repeats. */
export function mergeBans(lists) {
  const seen = new Set();
  const out = [];
  for (const item of lists.flat()) {
    const key = norm(item);
    if (key && !seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

// "Ice block / snowflake freeze" becomes two phrases. A bracketed note is dropped.
function phrases(item) {
  return item
    .replace(/\([^)]*\)/g, ' ')
    .split(/\s*(?:\/|,|;|\bor\b)\s*/i)
    .map(norm)
    .filter((p) => p.length >= 4);
}

const FIELDS = ['title', 'logline', 'proposition', 'world', 'device', 'hook', 'peak', 'end'];

/**
 * Ban items whose words appear in the card. A hit is a flag for the judge,
 * because a card may mention an item in order to avoid it.
 */
export function banHits(card, bans) {
  const text = ` ${norm(FIELDS.map((f) => card[f] ?? '').join(' . '))} `;
  return bans.filter((item) => phrases(item).some((p) => text.includes(` ${p} `) || text.includes(` ${p}s `)));
}
