#!/usr/bin/env node
// fetch_article.mjs — extract an article's main text + metadata as Markdown.
//
//   node fetch_article.mjs --url "<link>" --out <run>/source/article.md
//
// Uses trafilatura through uvx (no install step). Exit codes:
//   0  written
//   2  page fetched but no usable article text (paywall / JS-only) — fall back to WebFetch
//   1  tool or network failure

import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const argv = process.argv.slice(2);
const flag = (name, def = null) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : def;
};
const url = flag("url");
const out = flag("out");
if (!url || !out) {
  console.error("usage: fetch_article.mjs --url <link> --out <file>");
  process.exit(1);
}

const r = spawnSync(
  "uvx",
  ["--quiet", "trafilatura", "-u", url, "--markdown", "--with-metadata", "--no-comments"],
  { encoding: "utf8", timeout: 180_000, env: { ...process.env, PYTHONWARNINGS: "ignore" } },
);
if (r.error) {
  console.error(`✗ fetch_article: could not run uvx trafilatura (${r.error.message})`);
  process.exit(1);
}
const text = (r.stdout || "").trim();
const body = text.replace(/^---[\s\S]*?\n---\n?/, "").trim();
if (r.status !== 0 && !text) {
  console.error(`✗ fetch_article: trafilatura exited ${r.status}\n${(r.stderr || "").slice(-800)}`);
  process.exit(1);
}
if (body.length < 400) {
  console.error(
    `✗ fetch_article: only ${body.length} characters of article text — likely a paywall or a JS-only page. Use WebFetch and mark the file "extraction: summary-only".`,
  );
  process.exit(2);
}

mkdirSync(dirname(resolve(out)), { recursive: true });
// Keep the source URL in the frontmatter even if trafilatura omitted it.
const withUrl = /\nurl:/.test(text.slice(0, 2000)) ? text : text.replace(/^---\n/, `---\nurl: ${url}\n`);
writeFileSync(out, withUrl + "\n");
const words = body.split(/\s+/).length;
console.log(`✓ fetch_article: ${words} words → ${out}`);
