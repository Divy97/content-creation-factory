// Fetches each source URL in ledger.json and checks that the page holds the quote or the numbers.
// A blocked or script-built page is a warning. A page that loads without the claim is a failure.
// URLs come from web research, so the fetch refuses private hosts, follows few redirects, and caps the body.

import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

const WARN = 'warning';
const MIN_TEXT = 300;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', ndash: '-', mdash: '-', hellip: '...' };

export function htmlToText(html) {
  return html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ');
}

// Letters and digits only, so quote marks, dashes, and spacing cannot cause a miss.
const squash = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const digitTokens = (numbers) => numbers.flatMap((n) => n.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((t) => t.replace(/,/g, ''));
const hasNumber = (text, tok) => new RegExp(`(?<![\\d.])${tok.replace('.', '\\.')}(?!\\d)`).test(text.replace(/(\d),(?=\d)/g, '$1'));

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_HOPS = 5;

/** True for loopback, private, link-local, and metadata addresses. */
export function isPrivateAddress(ip) {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    // An IPv4 inside IPv6 may be written dotted (::ffff:127.0.0.1) or hex (::ffff:7f00:1).
    const mapped = v.match(/^(?:::ffff:|::)(?:(\d+\.\d+\.\d+\.\d+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/);
    if (mapped) {
      if (mapped[1]) return isPrivateAddress(mapped[1]);
      const hi = parseInt(mapped[2], 16), lo = parseInt(mapped[3], 16);
      return isPrivateAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    return v === '::1' || v === '::' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v);
  }
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

async function assertPublic(url) {
  const u = new URL(url);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error(`blocked scheme ${u.protocol}`);
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (addrs.some((a) => isPrivateAddress(a.address))) throw new Error('blocked private address');
}

async function readCapped(res) {
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) { await reader.cancel(); break; }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function fetchPage(url) {
  let target = url;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    await assertPublic(target);
    const res = await fetch(target, { headers: { 'user-agent': UA, accept: 'text/html,*/*' }, redirect: 'manual', signal: AbortSignal.timeout(20_000) });
    const next = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && next) { target = new URL(next, target).href; continue; }
    const type = res.headers.get('content-type') ?? '';
    return { status: res.status, type, text: (/html|text|xml/i.test(type) || !type) && res.body ? await readCapped(res) : '' };
  }
  throw new Error('too many redirects');
}

function judge(fact, source, page) {
  const base = { fact: fact.id, url: source.url };
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(new URL(source.url).hostname)) return { ...base, status: WARN, detail: 'YouTube pages cannot be checked here' };
  if (page.error) return { ...base, status: WARN, detail: `could not load the page (${page.error})` };
  if (page.status === 404 || page.status === 410) return { ...base, status: 'failed', detail: `the page does not exist (HTTP ${page.status})` };
  if (page.status >= 400) return { ...base, status: WARN, detail: `blocked (HTTP ${page.status})` };
  if (!page.text) return { ...base, status: WARN, detail: `not a text page (${page.type}), not checked` };
  const text = htmlToText(page.text);
  if (text.length < MIN_TEXT) return { ...base, status: WARN, detail: 'the page has almost no text, so it is probably built by script' };
  if (squash(text).includes(squash(source.quote))) return { ...base, status: 'ok', detail: 'quote found' };
  const nums = digitTokens(fact.numbers);
  if (nums.length && nums.every((n) => hasNumber(text, n))) return { ...base, status: 'ok', detail: 'numbers found, quote not found word for word' };
  const missing = nums.filter((n) => !hasNumber(text, n));
  return { ...base, status: 'failed', detail: `the page loads but has not the quote${missing.length ? ` and not the number${missing.length > 1 ? 's' : ''} ${missing.join(', ')}` : ''}` };
}

/**
 * Writes sources-check.json in the run and returns the failures as reasons.
 * @param {{ fetchPage?: typeof fetchPage }} [opts]
 */
export async function checkSources(run, { fetchPage: get = fetchPage } = {}) {
  const ledger = run.json('ledger.json');
  const pairs = ledger.facts.flatMap((fact) => fact.sources.map((source) => ({ fact, source })));
  const pages = new Map();
  const urls = [...new Set(pairs.map((p) => p.source.url))];
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(6, urls.length) }, async () => {
    while (cursor < urls.length) {
      const url = urls[cursor++];
      pages.set(url, await get(url).catch((e) => ({ error: e.cause?.code ?? e.message })));
    }
  }));
  const results = pairs.map(({ fact, source }) => judge(fact, source, pages.get(source.url)));
  run.write('sources-check.json', { checkedAt: new Date().toISOString(), results });
  return results.filter((r) => r.status === 'failed').map((r) => `${r.fact} source ${r.url}: ${r.detail}`);
}
