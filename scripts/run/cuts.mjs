/** A cut is one version of the video. Paths are run-relative. */

export function baseLang(run) {
  try { return run.json('brief.json').lang || run.state.lang || 'en'; } catch { return run.state.lang || 'en'; }
}

// A language cut always uses the shots of the current cut at the moment this is called, and the
// stage list puts language cuts after every fix. So a language queued before a fix picks up the fix:
// its build stage hashes the new shots file and reruns, while its translation (script only) does not.
export function cutsFor(run) {
  const lang = baseLang(run);
  const voice = `cuts/${lang}-voice`;
  const own = (id) => ({ id, lang, script: 'script.json', voice, dir: `cuts/${id}`, shots: `cuts/${id}/shots.json` });
  const fixes = run.state.fixes.map((f) => own(`fix-${f.n}`));
  const current = fixes.at(-1) ?? own('final');
  const langs = [...new Set(run.state.langs)].filter((l) => l !== lang).map((l) => ({
    id: l, lang: l, script: `cuts/${l}/script.json`, voice: `cuts/${l}-voice`, dir: `cuts/${l}`, shots: current.shots,
  }));
  return [own('draft'), own('final'), ...fixes, ...langs];
}

export function cut(run, id) {
  const found = cutsFor(run).find((c) => c.id === id);
  if (!found) throw new Error(`no cut "${id}" in this run`);
  return found;
}

/** The last fix, else the final cut. */
export function currentCut(run) {
  const cuts = cutsFor(run).filter((c) => c.id === 'final' || c.id.startsWith('fix-'));
  return cuts.at(-1);
}

/** The cut a fix starts from: the fix before it, else final. */
export function previousCut(run, id) {
  const chain = cutsFor(run).filter((c) => c.id === 'final' || c.id.startsWith('fix-'));
  const i = chain.findIndex((c) => c.id === id);
  if (i < 1) throw new Error(`cut "${id}" has no previous cut`);
  return chain[i - 1];
}
