// Turns the judge's raw answer into judge.json and judge.md. Code does the counting and the
// distinctness check, so a model that slips cannot put one idea in the top three twice.
import { GATES } from './schema.mjs';
import { renderCard } from './context.mjs';

const pairKey = (a, b) => [a, b].sort().join('|');

/**
 * @param {object} p
 * @param {object} p.raw the judge's answer
 * @param {object[]} p.cards the cards that were judged
 * @param {{ id: string, gate: string, why: string }[]} p.codeKills kills made before the judge saw anything
 * @param {{ vendor: string, model: string, crossVendor: boolean }} p.judge
 * @returns {{ ok: true, json: object, scores: object[], tournament: object[], notes: string[] } | { ok: false, error: string }}
 */
export function finish({ raw, cards, codeKills, judge }) {
  const known = new Set(cards.map((c) => c.id));
  const notes = [];

  const kills = codeKills.map((k) => ({ id: k.id, gate: k.gate, why: k.why }));
  const killed = new Set(kills.map((k) => k.id));
  for (const k of raw.kills ?? []) {
    if (!known.has(k.id) || !GATES.includes(k.gate) || killed.has(k.id)) continue;
    killed.add(k.id);
    kills.push({ id: k.id, gate: k.gate, why: k.why });
  }

  const root = new Map();
  const clusters = [];
  for (const c of raw.clusters ?? []) {
    if (!known.has(c.keep) || root.has(c.keep)) continue;
    const dupes = (c.duplicates ?? []).filter((d) => known.has(d) && d !== c.keep && !root.has(d));
    root.set(c.keep, c.keep);
    for (const d of dupes) root.set(d, c.keep);
    clusters.push({ keep: c.keep, duplicates: dupes, core: c.core });
  }
  for (const c of cards) if (!root.has(c.id)) root.set(c.id, c.id);

  // A finalist is a surviving cluster keeper, once per idea.
  const seenIdea = new Set();
  const finalists = [];
  for (const id of raw.finalists ?? []) {
    if (!known.has(id) || killed.has(id) || root.get(id) !== id || seenIdea.has(id)) continue;
    seenIdea.add(id);
    finalists.push(id);
  }
  if (finalists.length < 3) {
    return { ok: false, error: `only ${finalists.length} valid finalists came back. Finalists must be surviving cluster keepers that no gate killed, and there must be at least 3` };
  }

  const inSet = new Set(finalists);
  const rows = new Map();
  const tournament = [];
  for (const r of raw.tournament ?? []) {
    if (!inSet.has(r.a) || !inSet.has(r.b) || r.a === r.b) continue;
    const ok = (w) => w === r.a || w === r.b;
    if (!ok(r.first) || !ok(r.second) || rows.has(pairKey(r.a, r.b))) continue;
    rows.set(pairKey(r.a, r.b), r);
    tournament.push({ a: r.a, b: r.b, first: r.first, second: r.second, result: r.first === r.second ? r.first : 'tie', why: r.why });
  }
  const total = (finalists.length * (finalists.length - 1)) / 2;
  if (tournament.length < total) notes.push(`${total - tournament.length} of ${total} pairs were not judged and count as nothing`);

  const scores = new Map(finalists.map((id) => [id, { id, wins: 0, ties: 0, losses: 0 }]));
  for (const t of tournament) {
    const a = scores.get(t.a);
    const b = scores.get(t.b);
    if (t.result === 'tie') (a.ties++, b.ties++);
    else if (t.result === t.a) (a.wins++, b.losses++);
    else (b.wins++, a.losses++);
  }

  const said = new Map((raw.ranking ?? []).map((r, i) => [r.id, { i, why: r.why }]));
  const order = [...scores.values()].sort(
    (x, y) => y.wins - x.wins || y.ties - x.ties || (said.get(x.id)?.i ?? 99) - (said.get(y.id)?.i ?? 99) || x.id.localeCompare(y.id),
  );
  const why = (id) => said.get(id)?.why || tournament.find((t) => t.result === id)?.why || '';
  const ranking = order.map((s) => ({ id: s.id, why: why(s.id) }));

  const json = {
    judge,
    ranking,
    kills,
    verdict: raw.verdict,
    missing: raw.missing ?? '',
    clusters,
    scores: order,
  };
  return { ok: true, json, scores: order, tournament, notes };
}

const row = (cells) => `| ${cells.join(' | ')} |`;
const cell = (s) => String(s ?? '').replace(/\|/g, '/').replace(/\n+/g, ' ');

/** judge.md. The first line says so when the judge was not another vendor. */
export function renderJudgeMd({ json, cards, tournament, notes, bansHits, brief }) {
  const byId = new Map(cards.map((c) => [c.id, c]));
  const out = [];
  if (!json.judge.crossVendor) out.push('judge: same vendor', '');
  out.push(`# Judge: ${brief.topic}`, '');
  out.push(`Judge: ${json.judge.vendor} ${json.judge.model}${json.judge.crossVendor ? ', a different vendor from the host' : ', the same vendor as the host'}.`, '');
  out.push(`Verdict: **${json.verdict}**. ${json.missing}`, '');
  out.push('## Top three', '');
  json.ranking.slice(0, 3).forEach((r, i) => {
    const c = byId.get(r.id);
    out.push(`${i + 1}. **${r.id}. ${c.title}.** ${c.logline}`);
    out.push(`   Why: ${r.why}`);
    const hits = bansHits.get(r.id) ?? [];
    out.push(`   Ban list words in this card: ${hits.length ? hits.join(', ') : 'none'}.`);
  });
  out.push('', '## Clusters', '', row(['Keep', 'Duplicates', 'Core idea']), row(['---', '---', '---']));
  for (const c of json.clusters) out.push(row([c.keep, c.duplicates.join(', ') || '-', cell(c.core)]));
  out.push('', '## Kills', '');
  if (json.kills.length) {
    out.push(row(['Id', 'Gate', 'Reason']), row(['---', '---', '---']));
    for (const k of json.kills) out.push(row([k.id, k.gate, cell(k.why)]));
  } else out.push('None.');
  out.push('', '## Tournament', '', 'A win needs the same winner in both orders. Otherwise the pair is a tie.', '');
  out.push(row(['A', 'B', 'A then B', 'B then A', 'Result', 'Deciding point']), row(['---', '---', '---', '---', '---', '---']));
  for (const t of tournament) out.push(row([t.a, t.b, t.first, t.second, t.result, cell(t.why)]));
  for (const n of notes) out.push('', n);
  out.push('', '## Final ranking', '', row(['Rank', 'Id', 'Wins', 'Ties', 'Losses', 'Title']), row(['---', '---', '---', '---', '---', '---']));
  json.scores.forEach((s, i) => out.push(row([i + 1, s.id, s.wins, s.ties, s.losses, cell(byId.get(s.id)?.title)])));
  out.push('');
  return out.join('\n');
}
