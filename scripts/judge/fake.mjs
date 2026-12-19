// The canned judge for FACTORY_FAKE=1. It answers in the real schema, so the real code path runs.

export function fakeJudge(cards) {
  const ids = cards.map((c) => c.id).sort();
  const dead = ids.length > 4 ? ids[ids.length - 1] : null;
  const alive = ids.filter((id) => id !== dead).slice(0, 8);
  const tournament = [];
  for (const [i, a] of alive.entries()) {
    for (const b of alive.slice(i + 1)) tournament.push({ a, b, first: a, second: a, why: 'canned: the lower id wins' });
  }
  return {
    clusters: ids.map((id) => ({ keep: id, duplicates: [], core: 'canned' })),
    kills: dead ? [{ id: dead, gate: 'clear', why: 'canned kill' }] : [],
    finalists: alive,
    tournament,
    ranking: alive.slice(0, 3).map((id) => ({ id, why: 'canned' })),
    verdict: 'competent',
    missing: 'This is the canned judge from FACTORY_FAKE=1.',
  };
}
