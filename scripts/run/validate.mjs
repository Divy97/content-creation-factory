/**
 * One validator per data shape in docs/contract.md. Each takes parsed data and returns a list of
 * reasons, empty when the data is good. Paths in a reason say where, for example
 * `s03.labels[0].at: unknown line "l9"`.
 */

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const isUrl = (v) => { try { return /^https?:$/.test(new URL(v).protocol); } catch { return false; } };
const HEX = /^#[0-9a-fA-F]{6}$/;
const ids = (x) => (x instanceof Set ? x : new Set(x ?? []));

// A tiny reason collector so each validator reads as a list of rules.
function collector(root) {
  const errs = [];
  const at = (p) => (p ? `${root}${p.startsWith('[') ? '' : '.'}${p}` : root);
  const c = {
    errs,
    bad: (p, msg) => errs.push(`${root ? at(p) : p}: ${msg}`),
    obj(p, v) { if (!isObj(v)) { c.bad(p, 'expected an object'); return false; } return true; },
    arr(p, v, { min = 0, max = Infinity } = {}) {
      if (!Array.isArray(v)) { c.bad(p, 'expected a list'); return false; }
      if (v.length < min || v.length > max) { c.bad(p, `expected ${min} to ${max === Infinity ? 'any number of' : max} items, found ${v.length}`); }
      return true;
    },
    str(p, v) { if (!isStr(v)) c.bad(p, 'expected a non-empty string'); return isStr(v); },
    num(p, v, { min = -Infinity, max = Infinity, int = false } = {}) {
      const ok = typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max && (!int || Number.isInteger(v));
      if (!ok) c.bad(p, `expected a ${int ? 'whole ' : ''}finite number${min > -Infinity || max < Infinity ? ` from ${min} to ${max}` : ''}, found ${JSON.stringify(v)}`);
      return ok;
    },
    oneOf(p, v, list) { if (!list.includes(v)) c.bad(p, `unknown value ${JSON.stringify(v)}, expected one of ${list.join(', ')}`); },
    known(p, v, set, what) { if (set && !set.has(v)) c.bad(p, `unknown ${what} ${JSON.stringify(v)}`); },
  };
  return c;
}

export function brief(b) {
  const c = collector('brief');
  if (!c.obj('', b)) return c.errs;
  for (const k of ['topic', 'audience', 'angle']) c.str(k, b[k]);
  if (c.str('proposition', b.proposition)) {
    if (b.proposition.length > 220) c.bad('proposition', `too long for one sharp sentence (${b.proposition.length} characters, at most 220)`);
    if (/[.!?]["')]*\s+[A-Z]/.test(b.proposition) || b.proposition.includes('\n')) c.bad('proposition', 'must be one sentence');
  }
  if (!/^[a-z]{2,3}$/.test(b.lang ?? '')) c.bad('lang', `expected a language code such as "en", found ${JSON.stringify(b.lang)}`);
  c.num('seconds', b.seconds, { min: 30, max: 120 });
  if (c.arr('sourceUrls', b.sourceUrls)) b.sourceUrls.forEach((u, i) => { if (!isUrl(u)) c.bad(`sourceUrls[${i}]`, 'expected an http or https URL'); });
  return c.errs;
}

export function ledger(l) {
  const c = collector('ledger');
  if (!c.obj('', l)) return c.errs;
  const known = new Set();
  if (c.arr('facts', l.facts, { min: 1 })) {
    l.facts.forEach((f, i) => {
      const p = `facts[${i}]`;
      if (!c.obj(p, f)) return;
      if (!/^F\d+$/.test(f.id ?? '')) c.bad(`${p}.id`, `expected an id like "F1", found ${JSON.stringify(f.id)}`);
      else if (known.has(f.id)) c.bad(`${p}.id`, `duplicate id "${f.id}"`);
      else known.add(f.id);
      c.str(`${p}.claim`, f.claim);
      if (c.arr(`${p}.numbers`, f.numbers)) f.numbers.forEach((n, j) => { if (typeof n !== 'string') c.bad(`${p}.numbers[${j}]`, 'expected a string such as "543"'); });
      c.oneOf(`${p}.confidence`, f.confidence, ['high', 'medium']);
      if (c.arr(`${p}.sources`, f.sources, { min: 1 })) {
        f.sources.forEach((s, j) => {
          if (!c.obj(`${p}.sources[${j}]`, s)) return;
          if (!isUrl(s.url)) c.bad(`${p}.sources[${j}].url`, 'expected an http or https URL');
          c.str(`${p}.sources[${j}].quote`, s.quote);
        });
      }
    });
  }
  if (c.arr('views', l.views)) {
    l.views.forEach((v, i) => {
      if (!c.obj(`views[${i}]`, v)) return;
      c.str(`views[${i}].who`, v.who);
      c.str(`views[${i}].position`, v.position);
      if (!isUrl(v.url)) c.bad(`views[${i}].url`, 'expected an http or https URL');
    });
  }
  if (c.arr('mustSay', l.mustSay, { min: 3, max: 5 })) {
    l.mustSay.forEach((id, i) => c.known(`mustSay[${i}]`, id, known, 'fact id'));
    if (new Set(l.mustSay).size !== l.mustSay.length) c.bad('mustSay', 'has a repeated id');
  }
  return c.errs;
}

const CARD_TEXT = ['title', 'logline', 'proposition', 'world', 'device', 'hook', 'peak', 'end', 'whyNotCliche'];

/** @param {{ ledger?: object, count?: number, ids?: boolean }} opts  `ids: true` also requires C01 to C20 style ids */
export function concepts(cards, { ledger: led, count = 5, ids: wantIds = false } = {}) {
  const c = collector('concepts');
  if (!c.arr('', cards, { min: count, max: count })) return c.errs;
  const facts = led ? new Set(led.facts.map((f) => f.id)) : null;
  const seen = new Set();
  cards.forEach((card, i) => {
    const p = `[${i}]`;
    if (!c.obj(p, card)) return;
    for (const k of CARD_TEXT) c.str(`${p}.${k}`, card[k]);
    c.num(`${p}.probability`, card.probability, { min: 0, max: 1 });
    if (c.arr(`${p}.factIds`, card.factIds, { min: 1 })) card.factIds.forEach((f, j) => c.known(`${p}.factIds[${j}]`, f, facts, 'fact id'));
    if (wantIds) {
      if (!/^C\d{2}$/.test(card.id ?? '')) c.bad(`${p}.id`, `expected an id like "C07", found ${JSON.stringify(card.id)}`);
      else if (seen.has(card.id)) c.bad(`${p}.id`, `duplicate id "${card.id}"`);
      seen.add(card.id);
    }
  });
  return c.errs;
}

/** @param {{ ids?: Iterable<string> }} opts  concept ids that exist */
export function judge(j, { ids: conceptIds } = {}) {
  const c = collector('judge');
  if (!c.obj('', j)) return c.errs;
  const known = conceptIds ? ids(conceptIds) : null;
  if (c.obj('judge', j.judge)) {
    c.oneOf('judge.vendor', j.judge.vendor, ['openai', 'anthropic', 'google']);
    c.str('judge.model', j.judge.model);
    if (typeof j.judge.crossVendor !== 'boolean') c.bad('judge.crossVendor', 'expected true or false');
  }
  if (c.arr('ranking', j.ranking, { min: 3 })) {
    const seen = new Set();
    j.ranking.forEach((r, i) => {
      if (!c.obj(`ranking[${i}]`, r)) return;
      c.known(`ranking[${i}].id`, r.id, known, 'concept id');
      if (seen.has(r.id)) c.bad(`ranking[${i}].id`, `duplicate id "${r.id}"`);
      seen.add(r.id);
      c.str(`ranking[${i}].why`, r.why);
    });
  }
  if (c.arr('kills', j.kills)) {
    j.kills.forEach((k, i) => {
      if (!c.obj(`kills[${i}]`, k)) return;
      c.known(`kills[${i}].id`, k.id, known, 'concept id');
      c.oneOf(`kills[${i}].gate`, k.gate, ['cliche', 'true', 'world', 'makeable', 'clear']);
      c.str(`kills[${i}].why`, k.why);
    });
  }
  c.oneOf('verdict', j.verdict, ['exceptional', 'competent']);
  if (typeof j.missing !== 'string') c.bad('missing', 'expected a string, empty when nothing is missing');
  return c.errs;
}

function lookEntry(c, p, e, known) {
  if (!c.obj(p, e)) return;
  const q = (k) => (p ? `${p}.${k}` : k);
  c.known(q('conceptId'), e.conceptId, known, 'concept id');
  for (const k of ['name', 'style', 'font', 'peak', 'hook', 'end']) c.str(q(k), e[k]);
  if (c.arr(q('palette'), e.palette, { min: 2 })) e.palette.forEach((h, i) => { if (!HEX.test(h)) c.bad(`${q('palette')}[${i}]`, `expected a colour like "#0d1028", found ${JSON.stringify(h)}`); });
}

export function look(l, { ids: conceptIds, count = 3 } = {}) {
  const c = collector('look');
  if (!c.obj('', l) || !c.arr('looks', l.looks, { min: count, max: count })) return c.errs;
  const known = conceptIds ? ids(conceptIds) : null;
  l.looks.forEach((e, i) => lookEntry(c, `looks[${i}]`, e, known));
  if (new Set(l.looks.map((e) => e?.conceptId)).size !== l.looks.length) c.bad('looks', 'has two looks for one concept');
  return c.errs;
}

export function pick(p, { ids: conceptIds } = {}) {
  const c = collector('pick');
  if (c.obj('', p)) c.known('conceptId', p.conceptId, conceptIds ? ids(conceptIds) : null, 'concept id');
  if (isObj(p) && !isStr(p.conceptId)) c.bad('conceptId', 'expected a non-empty string');
  return c.errs;
}

export function style(s, { ids: conceptIds } = {}) {
  const c = collector('style');
  if (!c.obj('', s)) return c.errs;
  lookEntry(c, '', s, conceptIds ? ids(conceptIds) : null);
  c.str('ref', s.ref);
  return c.errs;
}

export function script(s, { ledger: led } = {}) {
  const c = collector('script');
  if (!c.obj('', s)) return c.errs;
  const facts = led ? new Set(led.facts.map((f) => f.id)) : null;
  c.str('title', s.title);
  c.str('caption', s.caption);
  if (c.arr('lines', s.lines, { min: 1 })) {
    const seen = new Set();
    s.lines.forEach((l, i) => {
      const p = `lines[${i}]`;
      if (!c.obj(p, l)) return;
      if (!/^l\d+$/.test(l.id ?? '')) c.bad(`${p}.id`, `expected an id like "l1", found ${JSON.stringify(l.id)}`);
      else if (seen.has(l.id)) c.bad(`${p}.id`, `duplicate id "${l.id}"`);
      seen.add(l.id);
      c.str(`${p}.text`, l.text);
      if (typeof l.delivery !== 'string') c.bad(`${p}.delivery`, 'expected a string');
      if (c.arr(`${p}.factIds`, l.factIds)) l.factIds.forEach((f, j) => c.known(`${p}.factIds[${j}]`, f, facts, 'fact id'));
    });
  }
  return c.errs;
}

/** @param {object} [sc] the script, to check line ids against */
export function timing(t, sc) {
  const c = collector('timing');
  if (!c.obj('', t)) return c.errs;
  c.num('seconds', t.seconds, { min: 0.1 });
  if (!c.arr('lines', t.lines, { min: 1 })) return c.errs;
  if (sc && t.lines.map((l) => l?.id).join() !== sc.lines.map((l) => l.id).join()) c.bad('lines', 'ids differ from the script lines');
  let prevEnd = 0;
  t.lines.forEach((l, i) => {
    const p = `lines[${i}]`;
    if (!c.obj(p, l)) return;
    const okS = c.num(`${p}.start`, l.start, { min: 0 });
    const okE = c.num(`${p}.end`, l.end, { min: 0 });
    if (okS && okE) {
      if (l.end <= l.start) c.bad(p, `ends (${l.end}) before it starts (${l.start})`);
      if (l.start < prevEnd - 0.001) c.bad(`${p}.start`, `${l.start} overlaps the previous line, which ends at ${prevEnd}`);
      prevEnd = l.end;
    }
    if (c.arr(`${p}.words`, l.words, { min: 1 })) {
      let prev = okS ? l.start : 0;
      l.words.forEach((w, j) => {
        const wp = `${p}.words[${j}]`;
        c.str(`${wp}.w`, w?.w);
        if (c.num(`${wp}.s`, w?.s, { min: 0 }) && c.num(`${wp}.e`, w?.e, { min: 0 })) {
          if (w.e < w.s || w.s < prev - 0.001) c.bad(wp, `times ${w.s} to ${w.e} are out of order`);
          prev = w.e;
        }
      });
    }
  });
  if (Number.isFinite(t.seconds) && t.seconds < prevEnd - 0.05) c.bad('seconds', `${t.seconds} is shorter than the last line end ${prevEnd}`);
  return c.errs;
}

export function critique(cr, { shots: shotIds } = {}) {
  const c = collector('critique');
  if (!c.obj('', cr) || !c.arr('notes', cr.notes)) return c.errs;
  const known = shotIds ? ids(shotIds) : null;
  cr.notes.forEach((n, i) => {
    if (!c.obj(`notes[${i}]`, n)) return;
    c.known(`notes[${i}].shot`, n.shot, known, 'shot id');
    c.str(`notes[${i}].problem`, n.problem);
    c.str(`notes[${i}].change`, n.change);
  });
  return c.errs;
}

// ---- shots ----

export const CANVAS = { w: 1080, h: 1920 };
export const CAPTION_BAND = { top: 1380, bottom: 1500 };
// The renderer sizes a label by its style; the build and this check use the same table.
export const LABEL_HEIGHT = { tag: 90, title: 200, number: 240, note: 140 };
export const SUB_HEIGHT = 60;
// The small line above a label's text.
export const KICKER_HEIGHT = 48;

const TECHNIQUES = ['layers', 'stopmotion', 'data'];
const ENTER = ['rise', 'drop', 'left', 'right', 'pop', 'fade', 'none'];
const IDLE = ['none', 'sway', 'float', 'tremble'];
const LIGHT = ['dark', 'glow', 'flicker', 'spot'];
const PARTICLE = ['dust', 'puff', 'sparks'];
const LABEL = Object.keys(LABEL_HEIGHT);
const TRANSITION = ['cut', 'fade', 'whip'];

/**
 * @param {object} data  shots.json
 * @param {object} sc  script.json, the lines every shot must cover
 * @param {object} [tm]  timing.json, for exact word counts. Without it word counts come from the script text.
 */
export function shots(data, sc, tm) {
  const errs = [];
  if (!isObj(data) || !Array.isArray(data.shots) || data.shots.length === 0) return ['shots: expected { "shots": [...] } with at least one shot'];
  const scriptIds = sc.lines.map((l) => l.id);
  const owner = new Map();
  const shotIds = new Set();

  const wordCount = (lineId) => {
    const t = tm?.lines?.find((l) => l.id === lineId)?.words?.length;
    return t ?? sc.lines.find((l) => l.id === lineId).text.trim().split(/\s+/).length;
  };

  data.shots.forEach((s, i) => {
    const sid = isStr(s?.id) ? s.id : `shots[${i}]`;
    const c = collector(sid);
    if (!c.obj('', s)) { errs.push(...c.errs); return; }
    if (!isStr(s.id) || !/^[A-Za-z0-9_-]{1,32}$/.test(s.id)) c.bad('id', 'expected 1 to 32 letters, digits, dashes or underscores');
    else if (shotIds.has(s.id)) c.bad('id', `duplicate shot id "${s.id}"`);
    shotIds.add(s.id);

    const own = new Set();
    if (c.arr('lines', s.lines, { min: 1 })) {
      s.lines.forEach((l, j) => {
        if (!scriptIds.includes(l)) return c.bad(`lines[${j}]`, `unknown line ${JSON.stringify(l)}`);
        if (owner.has(l)) return c.bad(`lines[${j}]`, `line "${l}" is already in ${owner.get(l)}`);
        owner.set(l, sid);
        own.add(l);
      });
    }

    // An anchor is { line, word | frac, offset? } on a line of this shot.
    const anchor = (p, a) => {
      if (!c.obj(p, a)) return;
      if (!own.has(a.line)) return c.bad(`${p}.line`, scriptIds.includes(a.line) ? `line "${a.line}" is not in this shot` : `unknown line ${JSON.stringify(a.line)}`);
      if ((a.word === undefined) === (a.frac === undefined)) c.bad(p, 'needs exactly one of word or frac');
      if (a.word !== undefined && c.num(`${p}.word`, a.word, { min: 0, int: true }) && a.word >= wordCount(a.line)) {
        c.bad(`${p}.word`, `line "${a.line}" has ${wordCount(a.line)} words, so the last index is ${wordCount(a.line) - 1}, found ${a.word}`);
      }
      if (a.frac !== undefined) c.num(`${p}.frac`, a.frac, { min: 0, max: 1 });
      if (a.offset !== undefined) c.num(`${p}.offset`, a.offset);
    };
    const list = (key, each) => {
      const v = s[key] ?? [];
      if (!c.arr(key, v)) return [];
      v.forEach((e, i) => c.obj(`${key}[${i}]`, e) && each(e, `${key}[${i}]`));
      return v;
    };
    const optNums = (p, e, keys) => keys.forEach((k) => e[k] !== undefined && c.num(`${p}.${k}`, e[k]));
    const uniq = (key, items) => {
      const seen = new Set();
      items.forEach((e, i) => {
        if (!isStr(e?.id)) c.bad(`${key}[${i}].id`, 'expected a non-empty string');
        else if (seen.has(e.id)) c.bad(`${key}[${i}].id`, `duplicate id "${e.id}"`);
        seen.add(e?.id);
      });
    };

    c.oneOf('technique', s.technique, TECHNIQUES);
    if (c.obj('direction', s.direction)) for (const k of ['movement', 'light', 'camera', 'sound']) if (typeof s.direction[k] !== 'string') c.bad(`direction.${k}`, 'expected a string');
    c.str('scene', s.scene);
    if (s.key !== undefined || s.technique === 'layers') c.oneOf('key', s.key, ['green', 'magenta']);

    const layers = list('layers', (l, p) => {
      c.str(`${p}.isolate`, l.isolate);
      c.num(`${p}.depth`, l.depth, { min: 0, max: 1 });
      if (c.obj(`${p}.enter`, l.enter)) {
        c.oneOf(`${p}.enter.type`, l.enter.type, ENTER);
        anchor(`${p}.enter.at`, l.enter.at);
        c.num(`${p}.enter.dur`, l.enter.dur, { min: 0 });
      }
      if (l.idle !== undefined) c.oneOf(`${p}.idle`, l.idle, IDLE);
      (c.arr(`${p}.moves`, l.moves ?? []) ? l.moves ?? [] : []).forEach((m, k) => {
        const mp = `${p}.moves[${k}]`;
        if (!c.obj(mp, m)) return;
        anchor(`${mp}.at`, m.at);
        c.num(`${mp}.dur`, m.dur, { min: 0 });
        optNums(mp, m, ['x', 'y', 'scale', 'rotate', 'opacity']);
      });
    });
    uniq('layers', layers);
    if (s.technique === 'layers' && (layers.length < 1 || layers.length > 4)) c.bad('layers', `a layers shot needs 1 to 4 layers, found ${layers.length}`);

    const poses = list('poses', (e, p) => { c.str(`${p}.prompt`, e.prompt); anchor(`${p}.at`, e.at); });
    uniq('poses', poses);
    if (s.technique === 'stopmotion' && (poses.length < 5 || poses.length > 12)) c.bad('poses', `a stopmotion shot needs 5 to 12 poses, found ${poses.length}`);

    list('camera', (e, p) => {
      anchor(`${p}.at`, e.at);
      c.num(`${p}.zoom`, e.zoom, { min: 1 });
      c.num(`${p}.dur`, e.dur, { min: 0 });
      optNums(p, e, ['fx', 'fy']);
    });
    list('lights', (e, p) => {
      c.oneOf(`${p}.type`, e.type, LIGHT);
      anchor(`${p}.at`, e.at);
      c.num(`${p}.dur`, e.dur, { min: 0 });
      optNums(p, e, ['x', 'y', 'r', 'to']);
      if (e.color !== undefined && !HEX.test(e.color)) c.bad(`${p}.color`, `expected a colour like "#ffdc8c", found ${JSON.stringify(e.color)}`);
    });
    list('particles', (e, p) => {
      c.oneOf(`${p}.type`, e.type, PARTICLE);
      anchor(`${p}.at`, e.at);
      c.num(`${p}.dur`, e.dur, { min: 0 });
      optNums(p, e, ['x', 'y']);
      c.num(`${p}.count`, e.count, { min: 0, int: true });
    });

    const labels = list('labels', (e, p) => {
      c.oneOf(`${p}.style`, e.style, LABEL);
      c.str(`${p}.text`, e.text);
      if (e.sub !== undefined && typeof e.sub !== 'string') c.bad(`${p}.sub`, 'expected a string');
      anchor(`${p}.at`, e.at);
      c.num(`${p}.dur`, e.dur, { min: 0.1 });
      optNums(p, e, ['countFrom']);
      const okX = c.num(`${p}.x`, e.x, { min: 0 });
      const okY = c.num(`${p}.y`, e.y, { min: 0 });
      const okW = c.num(`${p}.w`, e.w, { min: 1 });
      if (okX && okW && e.x + e.w > CANVAS.w) c.bad(p, `box runs past the canvas edge (x ${e.x} + w ${e.w} > ${CANVAS.w})`);
      if (okY && LABEL.includes(e.style)) {
        const bottom = e.y + LABEL_HEIGHT[e.style] + (e.kicker ? KICKER_HEIGHT : 0) + (e.sub ? SUB_HEIGHT : 0);
        if (bottom > CANVAS.h) c.bad(p, `box runs past the canvas bottom (y ${e.y} to ${bottom} > ${CANVAS.h})`);
        if (e.y < CAPTION_BAND.bottom && bottom > CAPTION_BAND.top) c.bad(p, `box y ${e.y} to ${bottom} overlaps the caption band ${CAPTION_BAND.top} to ${CAPTION_BAND.bottom}`);
      }
      if (e.factIds !== undefined && !(Array.isArray(e.factIds) && e.factIds.every(isStr))) c.bad(`${p}.factIds`, 'expected a list of fact ids');
    });
    uniq('labels', labels);
    if (s.technique === 'data' && labels.length < 1) c.bad('labels', 'a data shot needs at least one label');

    list('sfx', (e, p) => { c.str(`${p}.name`, e.name); anchor(`${p}.at`, e.at); optNums(p, e, ['gain']); });
    list('shake', (e, p) => { anchor(`${p}.at`, e.at); c.num(`${p}.strength`, e.strength, { min: 0 }); });
    if (s.transition !== undefined) c.oneOf('transition', s.transition, TRANSITION);
    errs.push(...c.errs);
  });

  // Every script line belongs to exactly one shot, in order.
  const order = [];
  data.shots.forEach((s) => (Array.isArray(s?.lines) ? s.lines : []).forEach((l) => scriptIds.includes(l) && order.push(l)));
  for (const l of scriptIds) if (!owner.has(l)) errs.push(`script: line "${l}" is not in any shot`);
  const idx = order.map((l) => scriptIds.indexOf(l));
  idx.forEach((v, i) => { if (i > 0 && v < idx[i - 1]) errs.push(`shots: line "${order[i]}" comes after "${order[i - 1]}" but the script has it before`); });
  return errs;
}
