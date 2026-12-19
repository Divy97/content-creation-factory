#!/usr/bin/env node
// check_run.mjs — deterministic gates for a studio run.
//
//   node check_run.mjs research <run-dir>
//   node check_run.mjs script   <run-dir>
//   node check_run.mjs storyboard <run-dir>
//
// Prints one line per check (✓ / ✗) and exits 1 if any check fails.

import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const [stage, runArg] = process.argv.slice(2);
if (!["research", "script", "storyboard"].includes(stage) || !runArg) {
  console.error("usage: check_run.mjs <research|script|storyboard> <run-dir>");
  process.exit(1);
}
const run = resolve(runArg);
const results = [];
const check = (ok, label, detail = "") => results.push({ ok: !!ok, label, detail });
const read = (p) => (existsSync(p) ? readFileSync(p, "utf8") : null);

// Split a markdown file into { "## Heading": body } by H2.
function sections(md) {
  const out = {};
  let cur = null;
  for (const line of md.split(/\r?\n/)) {
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h) {
      cur = h[1].toLowerCase();
      out[cur] = "";
      continue;
    }
    if (cur) out[cur] += line + "\n";
  }
  return out;
}
const findSection = (secs, prefix) => {
  const k = Object.keys(secs).find((s) => s.startsWith(prefix));
  return k ? secs[k] : null;
};

// Ledger rows: | F1 | claim | [1][2] | 2 | high | note |
function parseLedger(md) {
  const secs = sections(md);
  const body = findSection(secs, "fact ledger") ?? "";
  const rows = [];
  for (const line of body.split("\n")) {
    const cells = line.split("|").map((c) => c.trim());
    if (cells.length < 6 || !/^F\d+$/i.test(cells[1])) continue;
    rows.push({
      id: cells[1].toUpperCase(),
      claim: cells[2],
      sources: [...cells[3].matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])),
      confidence: (cells[5] || "").toLowerCase(),
    });
  }
  const srcBody = findSection(secs, "sources") ?? "";
  const listed = new Set(
    [...srcBody.matchAll(/^\s*(\d+)\.\s+\S/gm)].map((m) => Number(m[1])),
  );
  return { rows, listed, secs };
}

function checkResearch() {
  const md = read(join(run, "RESEARCH.md"));
  check(md, "RESEARCH.md exists");
  if (!md) return;
  const { rows, listed, secs } = parseLedger(md);
  check(rows.length >= 3, "ledger has ≥3 claims", `found ${rows.length}`);
  const unsourced = rows.filter((r) => r.sources.length === 0).map((r) => r.id);
  check(!unsourced.length, "every claim cites a source", unsourced.join(", "));
  const dangling = rows.flatMap((r) => r.sources.filter((n) => !listed.has(n)).map((n) => `${r.id}→[${n}]`));
  check(!dangling.length, "every cited source is listed under ## Sources", dangling.join(", "));
  const badConf = rows.filter((r) => !["high", "medium", "low"].includes(r.confidence)).map((r) => r.id);
  check(!badConf.length, "confidence is high|medium|low", badConf.join(", "));
  check(rows.some((r) => r.confidence === "high"), "at least one high-confidence claim");
  for (const s of ["in one line", "what it means for the viewer", "hook bank", "candidate angles"]) {
    const body = findSection(secs, s);
    check(body && body.trim().length > 10, `section "## ${s}" present`);
  }

  // Hook bank rows: | H1 | material | pull | family | F1, F2 | [3] |
  const byId = new Map(rows.map((r) => [r.id, r]));
  const hooks = (findSection(secs, "hook bank") ?? "")
    .split("\n")
    .map((l) => l.split("|").map((c) => c.trim()))
    .filter((c) => c.length >= 6 && /^H\d+$/i.test(c[1]))
    .map((c) => ({ id: c[1].toUpperCase(), facts: [...c.join(" ").matchAll(/\bF\d+\b/gi)].map((m) => m[0].toUpperCase()) }));
  check(hooks.length >= 5, "hook bank has ≥5 rows", `found ${hooks.length}`);
  const ungrounded = hooks.filter((h) => !h.facts.length).map((h) => h.id);
  check(!ungrounded.length, "every hook-bank row cites ledger facts", ungrounded.join(", "));
  const weak = hooks.flatMap((h) =>
    h.facts.filter((f) => !byId.has(f) || byId.get(f).confidence === "low").map((f) => `${h.id}→${f}`),
  );
  check(!weak.length, "hook-bank facts exist in the ledger and are not low", weak.join(", "));
  check(existsSync(join(run, "source", "article.md")), "source/article.md exists");
}

// SCRIPT.md lines: "## Line N — label (Frame N)" + **Facts:** + indented spoken text.
function parseScript(md) {
  const out = [];
  let cur = null;
  const flush = () => cur && out.push(cur);
  for (const line of md.split(/\r?\n/)) {
    const h = line.match(/^#{2,3}\s+(.*?)\(frame\s+(\d+)\)/i);
    if (h) {
      flush();
      cur = { label: h[1].trim(), frame: Number(h[2]), raw: "", text: "", facts: [], delivery: null, peak: false };
      continue;
    }
    if (!cur) continue;
    const f = line.match(/^\s*\*\*Facts:\*\*\s*(.*)$/i);
    if (f) {
      cur.facts = [...f[1].matchAll(/F\d+/gi)].map((m) => m[0].toUpperCase());
      continue;
    }
    const d = line.match(/^\s*\*\*Delivery:\*\*\s*(.*)$/i);
    if (d) { cur.delivery = d[1].trim(); continue; }
    if (/^\s*\*\*Peak:\*\*\s*yes\b/i.test(line)) { cur.peak = true; continue; }
    if (/^\s*\*\*/.test(line)) continue;
    const m = line.match(/^(?: {4,}|\t)(.+)$/);
    if (m) cur.raw += (cur.raw ? " " : "") + m[1].trim();
  }
  flush();
  // Spoken text without voice markup (references/voice.md): *emphasis* and <tags>.
  for (const l of out) l.text = l.raw.replace(/<[^>]+>/g, " ").replace(/\*/g, "").replace(/\s+/g, " ").trim();
  return out;
}

function checkScript() {
  const md = read(join(run, "video", "SCRIPT.md"));
  check(md, "video/SCRIPT.md exists");
  if (!md) return;
  const lines = parseScript(md);
  check(lines.length >= 3, "script has ≥3 lines", `found ${lines.length}`);
  const empty = lines.filter((l) => !l.text).map((l) => l.frame);
  check(!empty.length, "every line has indented spoken text", empty.length ? `frames ${empty.join(", ")}` : "");
  const frames = lines.map((l) => l.frame);
  const contiguous = frames.every((f, i) => f === i + 1);
  check(contiguous, "frame numbers run 1..N with no gaps", frames.join(","));

  const research = read(join(run, "RESEARCH.md")) ?? "";
  const { rows } = parseLedger(research);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const used = new Set(lines.flatMap((l) => l.facts));
  const unknown = [...used].filter((id) => !byId.has(id));
  check(!unknown.length, "every **Facts:** id exists in the ledger", unknown.join(", "));
  const low = [...used].filter((id) => byId.get(id)?.confidence === "low");
  check(!low.length, "no low-confidence fact is used", low.join(", "));

  const angle = read(join(run, "ANGLE.md")) ?? "";
  const mustBody = findSection(sections(angle), "must-say facts") ?? "";
  const must = [...mustBody.matchAll(/F\d+/gi)].map((m) => m[0].toUpperCase());
  const missing = must.filter((id) => !used.has(id));
  check(!missing.length, "every must-say fact from ANGLE.md is used", missing.join(", "));

  const lenMatch = angle.match(/^length_s:\s*(\d+)/m);
  const lengthS = lenMatch ? Number(lenMatch[1]) : 38;
  const wps = Number(process.env.STUDIO_WORDS_PER_SECOND || 2.5);
  const budget = Math.round(lengthS * wps);
  const words = lines.reduce((n, l) => n + l.text.split(/\s+/).filter(Boolean).length, 0);
  const within = Math.abs(words - budget) <= budget * 0.15;
  check(within, "word count within ±15% of budget", `${words} words vs budget ${budget} (${lengthS}s × ${wps}/s)`);

  // Shape: hook first, takeaway last (or second-to-last before one CTA line).
  const label = (l) => (l?.label ?? "").replace(/^line\s+\d+\s*[—–-]\s*/i, "").toLowerCase();
  check(/hook/.test(label(lines[0])), "line 1 is the Hook", lines[0] ? `label "${lines[0].label}"` : "");

  const ctaMatch = angle.match(/^cta:\s*(share|comment|none)\b/im);
  const cta = ctaMatch ? ctaMatch[1].toLowerCase() : null;
  check(cta, "ANGLE.md sets cta: share | comment | none");
  const last = lines[lines.length - 1];
  const hasCtaLine = /\bcta\b/.test(label(last));
  const takeawayLine = hasCtaLine ? lines[lines.length - 2] : last;
  check(/takeaway/.test(label(takeawayLine)), "a Takeaway line ends the reel (before the CTA, if any)",
    takeawayLine ? `found "${takeawayLine.label}"` : "");
  check(lines.filter((l) => /\bcta\b/.test(label(l))).length <= 1, "at most one CTA line");
  if (cta === "none") {
    check(!hasCtaLine, "cta none → no CTA line");
  } else if (cta) {
    const asks = cta === "share"
      ? /\b(send|share|forward|tag)\b/i.test(last?.text ?? "")
      : /\?|\b(comment|tell us|below)\b/i.test(last?.text ?? "");
    check(hasCtaLine && asks, `cta ${cta} → last line is a CTA that asks to ${cta}`,
      last ? `"${last.text.slice(0, 60)}…"` : "");
  }

  const bad = lines.filter((l) => /…|\.\.\.|[\u{1F300}-\u{1FAFF}]|[()[\]]/u.test(l.text)).map((l) => l.frame);
  check(!bad.length, "no ellipses, emoji or brackets in spoken text", bad.length ? `frames ${bad.join(", ")}` : "");

  // Direction (references/voice.md).
  const undirected = lines.filter((l) => !l.delivery).map((l) => l.frame);
  check(!undirected.length, "every line has a **Delivery:** note", undirected.length ? `frames ${undirected.join(", ")}` : "");
  const wordy = lines.filter((l) => l.delivery && l.delivery.split(/\s+/).length > 8).map((l) => l.frame);
  check(!wordy.length, "Delivery notes are 8 words or fewer", wordy.length ? `frames ${wordy.join(", ")}` : "");
  const emph = (l) => (l.raw.match(/\*[^*]+\*/g) ?? []).length;
  check(lines[0] && emph(lines[0]) >= 1, "the hook has at least one *emphasis*");
  const overEmph = lines.filter((l) => emph(l) > 2).map((l) => l.frame);
  check(!overEmph.length, "no line has more than 2 *emphases*", overEmph.length ? `frames ${overEmph.join(", ")}` : "");
  const unpaired = lines.filter((l) => (l.raw.match(/\*/g) ?? []).length % 2).map((l) => l.frame);
  check(!unpaired.length, "every *emphasis* is closed", unpaired.length ? `frames ${unpaired.join(", ")}` : "");
  const TAGS = new Set(["short pause", "long pause", "breath", "chuckle", "chuckles", "laugh", "sigh", "sighs", "gasp", "whispers", "whispering", "exhales", "tsk", "phew"]);
  const tagsOf = (l) => [...l.raw.matchAll(/<([^>]+)>/g)].map((m) => m[1].trim().toLowerCase());
  const unknownTags = lines.flatMap((l) => tagsOf(l).filter((t) => !TAGS.has(t)).map((t) => `${l.frame}:<${t}>`));
  check(!unknownTags.length, "only documented voice tags are used", unknownTags.join(", "));
  const tagHeavy = lines.filter((l) => tagsOf(l).length > 1).map((l) => l.frame);
  const tagTotal = lines.reduce((n, l) => n + tagsOf(l).length, 0);
  check(!tagHeavy.length && tagTotal <= 3, "at most 1 tag per line and 3 per reel",
    `${tagTotal} total${tagHeavy.length ? `; frames ${tagHeavy.join(", ")} have more than 1` : ""}`);
  const longSentences = lines.flatMap((l) =>
    l.text.split(/(?<=[.!?])\s+/).filter((sn) => sn.split(/\s+/).filter(Boolean).length > 16).map(() => l.frame));
  check(!longSentences.length, "no spoken sentence is over 16 words", longSentences.length ? `frames ${[...new Set(longSentences)].join(", ")}` : "");

  // Shape (references/screenwriting.md § 6).
  const peaks = lines.filter((l) => l.peak).map((l) => l.frame);
  check(peaks.length === 1 && peaks[0] !== 1, "exactly one line is marked **Peak:** yes (not the hook)",
    peaks.length ? `frames ${peaks.join(", ")}` : "none marked");
}

// Storyboard (references/storyboard.md). Frame workers see only their own block, so
// studio's layout limit has to be written into every one of them.
function checkStoryboard() {
  const md = read(join(run, "video", "STORYBOARD.md"));
  check(md, "video/STORYBOARD.md exists");
  if (!md) return;
  check(/^format:\s*1080x1920\s*$/m.test(md), "format: 1080x1920");
  const blocks = md.split(/^(?=## Frame \d+)/m).filter((b) => /^## Frame \d+/.test(b));
  const frameNo = (b) => b.match(/^## Frame (\d+)/)[1];
  check(blocks.length >= 3, "storyboard has ≥3 frames", `found ${blocks.length}`);
  const script = read(join(run, "video", "SCRIPT.md"));
  if (script) {
    const lines = parseScript(script).length;
    check(blocks.length === lines, "one frame per script line", `${blocks.length} frames, ${lines} lines`);
  }
  const unlimited = blocks.filter((b) => !/layout limit:.*\b1360\b/i.test(b)).map(frameNo);
  check(!unlimited.length, "every frame carries the layout limit (above y 1360)", unlimited.length ? `frames ${unlimited.join(", ")}` : "");
}

if (stage === "research") checkResearch();
else if (stage === "script") checkScript();
else checkStoryboard();

let failed = 0;
for (const r of results) {
  if (!r.ok) failed++;
  console.log(`${r.ok ? "✓" : "✗"} ${r.label}${r.detail ? ` — ${r.detail}` : ""}`);
}
console.log(failed ? `\n✗ ${stage} gate: ${failed} check(s) failed` : `\n✓ ${stage} gate passed`);
process.exit(failed ? 1 : 0);
