#!/usr/bin/env node
// Fetch the text of one source for an agent to read.
//
//   node fetch_source.mjs --url "<article or YouTube link>" --out <file.md>
//
// Articles go through trafilatura and YouTube videos through yt-dlp captions, both via uvx, so
// nothing is installed. Exit codes:
//   0  written
//   2  fetched but no usable text (paywall, JS-only page, or no captions). Open the page another way.
//   1  tool or network failure

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const argv = process.argv.slice(2);
const flag = (name) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : null; };
const url = flag('url');
const out = flag('out');
if (!url || !out) {
  console.error('usage: fetch_source.mjs --url <link> --out <file>');
  process.exit(1);
}

const uvx = (args, timeout) => spawnSync('uvx', ['--quiet', ...args], { encoding: 'utf8', timeout, env: { ...process.env, PYTHONWARNINGS: 'ignore' } });
const fail = (code, message) => { console.error(`fetch_source: ${message}`); process.exit(code); };
const isYouTube = /^(www\.|m\.)?(youtube\.com|youtu\.be)$/.test(new URL(url).hostname);

function save(text, words, how) {
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(out, text.endsWith('\n') ? text : `${text}\n`);
  console.log(`fetch_source: ${words} words (${how}) -> ${out}`);
}

function article() {
  const r = uvx(['trafilatura', '-u', url, '--markdown', '--with-metadata', '--no-comments'], 180_000);
  if (r.error) fail(1, `could not run uvx trafilatura (${r.error.message})`);
  const text = (r.stdout || '').trim();
  const body = text.replace(/^---[\s\S]*?\n---\n?/, '').trim();
  if (r.status !== 0 && !text) fail(1, `trafilatura exited ${r.status}\n${(r.stderr || '').slice(-800)}`);
  if (body.length < 400) fail(2, `only ${body.length} characters of article text, likely a paywall or a JS-only page. Use WebFetch and mark the file "extraction: summary-only".`);
  const withUrl = /\nurl:/.test(text.slice(0, 2000)) ? text : text.replace(/^---\n/, `---\nurl: ${url}\n`);
  save(withUrl, body.split(/\s+/).length, 'article');
}

const stamp = (t) => `[${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}]`;
const seconds = (hms) => hms.split(':').reduce((a, p) => a * 60 + parseFloat(p), 0);

// Auto captions repeat each line as the next cue rolls in, so a line is kept only when it is new.
function vttToText(vtt) {
  const lines = [];
  let start = 0;
  let last = '';
  for (const raw of vtt.split(/\r?\n/)) {
    const time = raw.match(/^(\d+:\d+:\d+\.\d+|\d+:\d+\.\d+) --> /);
    if (time) { start = seconds(time[1]); continue; }
    if (/^(WEBVTT|Kind:|Language:|NOTE)/.test(raw) || !raw.trim()) continue;
    const text = raw.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();
    if (!text || text === last) continue;
    last = text;
    lines.push({ start, text });
  }
  const paras = [];
  for (const l of lines) {
    const p = paras.at(-1);
    if (p && l.start - p.start < 30) p.text += ` ${l.text}`;
    else paras.push({ start: l.start, text: l.text });
  }
  return paras.map((p) => `${stamp(p.start)} ${p.text}`).join('\n\n');
}

function youtube() {
  const dir = mkdtempSync(join(tmpdir(), 'factory-yt-'));
  // Asking for many languages at once trips YouTube's rate limit, so ask for English, then the video's own language.
  const grab = (langs) => {
    const r = uvx(['yt-dlp', '--skip-download', '--ignore-errors', '--write-info-json', '--write-subs', '--write-auto-subs',
      '--sub-langs', langs, '--sub-format', 'vtt', '--no-playlist', '-o', join(dir, 'v'), url], 240_000);
    if (r.error) fail(1, `could not run uvx yt-dlp (${r.error.message})`);
    const files = readdirSync(dir);
    const info = files.find((f) => f.endsWith('.info.json'));
    if (!info) fail(1, `yt-dlp exited ${r.status}\n${(r.stderr || '').split('\n').filter((l) => !l.startsWith('WARNING')).slice(-4).join('\n')}`);
    return { meta: JSON.parse(readFileSync(join(dir, info), 'utf8')), vtt: files.find((f) => f.endsWith('.vtt')) };
  };
  try {
    let { meta, vtt } = grab('en,en-orig');
    const own = meta.language && meta.language !== 'en' ? meta.language : null;
    if (!vtt && own) ({ vtt } = grab(`${own},${own}-orig`));
    if (!vtt) fail(2, 'this video has no captions, so there is no transcript to read');
    const lang = vtt.split('.').at(-2);
    const auto = !meta.subtitles?.[lang];
    const transcript = vttToText(readFileSync(join(dir, vtt), 'utf8'));
    const date = /^\d{8}$/.test(meta.upload_date ?? '') ? meta.upload_date.replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3') : '';
    const head = ['---', `url: ${url}`, `title: ${JSON.stringify(meta.title ?? '')}`, `channel: ${JSON.stringify(meta.channel ?? meta.uploader ?? '')}`,
      `date: ${date}`, `duration: ${meta.duration ?? ''}`, `extraction: youtube captions, ${lang}${auto ? ' (auto-generated)' : ''}`, '---', ''].join('\n');
    save(`${head}\n${transcript}`, transcript.split(/\s+/).length, 'youtube captions');
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

(isYouTube ? youtube : article)();
