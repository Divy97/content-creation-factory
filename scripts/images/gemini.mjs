// Image generation through the Gemini API with GEMINI_API_KEY.
// Primary path is the Interactions API with the current default image model (Google's image docs,
// checked 2026-12-19). If that endpoint or model id is refused, one fallback goes to the classic
// generateContent call on the previous image model. The reply is searched for the image bytes
// instead of read from a fixed path, so a change of reply shape does not break it.
import { readFile, rm, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { toPng } from './pixels.mjs';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const MODEL = process.env.FACTORY_GEMINI_MODEL || 'gemini-nano-banana-3';
export const FALLBACK_MODEL = 'gemini-3.1-flash-image';
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function geminiKey() {
  try {
    const keys = (await import('../keys.mjs')).loadKeys?.();
    const k = (await keys)?.GEMINI_API_KEY;
    const v = typeof k === 'string' ? k : k?.value;
    if (v) return v;
  } catch {}
  return process.env.GEMINI_API_KEY || '';
}

async function refParts(refs) {
  return Promise.all(refs.map(async (r) => ({ mime: MIME[extname(r).toLowerCase()] ?? 'image/png', data: (await readFile(r)).toString('base64') })));
}

function interactionsBody(prompt, parts, model) {
  return {
    path: '/interactions',
    headers: { 'Api-Revision': '2026-05-20' },
    body: {
      model,
      input: [{ type: 'text', text: prompt }, ...parts.map((p) => ({ type: 'image', mime_type: p.mime, data: p.data }))],
      response_format: { type: 'image', mime_type: 'image/png', aspect_ratio: '9:16', image_size: '1K' },
    },
  };
}

function generateContentBody(prompt, parts, model) {
  return {
    path: `/models/${model}:generateContent`,
    headers: {},
    body: {
      contents: [{ parts: [{ text: prompt }, ...parts.map((p) => ({ inline_data: { mime_type: p.mime, data: p.data } }))] }],
      generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '9:16' } },
    },
  };
}

export function findImage(node) {
  if (!node || typeof node !== 'object') return null;
  const data = node.data ?? node.inlineData?.data ?? node.inline_data?.data;
  if (typeof data === 'string' && data.length > 1000 && !/\s/.test(data.slice(0, 100))) return data;
  for (const v of Object.values(node)) {
    const hit = findImage(v);
    if (hit) return hit;
  }
  return null;
}

class GeminiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function call(req, key, timeoutMs) {
  const res = await fetch(BASE + req.path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key, ...req.headers },
    body: JSON.stringify(req.body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = null; }
  if (!res.ok) {
    const msg = String(json?.error?.message ?? text).replace(/\s+/g, ' ').slice(0, 220);
    if (res.status === 429 && /free tier|limit: 0/i.test(msg)) {
      throw new GeminiError('Gemini image generation has no quota on this key (free tier). Turn on billing for the key in Google AI Studio, or log in to Codex.', 429);
    }
    throw new GeminiError(`Gemini returned ${res.status}: ${msg}`, res.status);
  }
  const data = findImage(json);
  if (!data) throw new GeminiError('Gemini returned no image (the prompt may have been blocked)', 502);
  return Buffer.from(data, 'base64');
}

export async function generate({ prompt, refs = [], out, timeoutMs = 180_000, retries = 2 }) {
  const key = await geminiKey();
  if (!key) throw new Error('GEMINI_API_KEY is not set. Run /factory:setup.');
  if (refs.length > 14) refs = refs.slice(0, 14);
  const parts = await refParts(refs);
  const requests = [interactionsBody(prompt, parts, MODEL), generateContentBody(prompt, parts, FALLBACK_MODEL)];
  let last;
  for (const req of requests) {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const bytes = await call(req, key, timeoutMs);
        const raw = `${out}.in`;
        await writeFile(raw, bytes);
        try { await toPng(raw, out); } finally { await rm(raw, { force: true }); }
        return;
      } catch (e) {
        last = e;
        if (e.status === 429 && /no quota/.test(e.message)) throw e;
        if (e.status && e.status < 500 && e.status !== 429) break; // refused: try the next request shape
        await sleep(2000 * (attempt + 1));
      }
    }
  }
  throw new Error(String(last?.message ?? last).replaceAll(key, '***'));
}
