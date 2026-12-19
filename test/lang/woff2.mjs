// Reads the code points a WOFF2 font has glyphs for. The cmap table is stored as it is, so only the table directory and
// the Brotli stream need decoding.
import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';

const KNOWN = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca'];

export function cmapOf(file) {
  const b = readFileSync(file);
  if (b.toString('latin1', 0, 4) !== 'wOF2') throw new Error(`${file} is not a WOFF2 file`);
  const count = b.readUInt16BE(12), packed = b.readUInt32BE(20);
  let at = 48;
  const base128 = () => { let n = 0; for (let i = 0; i < 5; i++) { const c = b[at++]; n = n * 128 + (c & 0x7f); if (!(c & 0x80)) break; } return n; };
  const tables = [];
  for (let i = 0; i < count; i++) {
    const flags = b[at++];
    const index = flags & 0x3f;
    const tag = index === 0x3f ? (at += 4, b.toString('latin1', at - 4, at)) : (KNOWN[index] ?? '');
    const length = base128();
    const version = flags >> 6;
    const transformed = tag === 'glyf' || tag === 'loca' ? version === 0 : version !== 0;
    tables.push({ tag, size: transformed ? base128() : length });
  }
  const data = brotliDecompressSync(b.subarray(at, at + packed));
  let from = 0;
  const hit = tables.find((t) => { if (t.tag === 'cmap') return true; from += t.size; return false; });
  const cmap = data.subarray(from, from + hit.size);
  const have = new Set();
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const sub = cmap.subarray(cmap.readUInt32BE(8 + i * 8));
    const format = sub.readUInt16BE(0);
    if (format === 12) {
      for (let g = 0; g < sub.readUInt32BE(12); g++) for (let c = sub.readUInt32BE(16 + g * 12); c <= sub.readUInt32BE(20 + g * 12); c++) have.add(c);
    } else if (format === 4) {
      const n = sub.readUInt16BE(6) / 2;
      for (let s = 0; s < n; s++) {
        const end = sub.readUInt16BE(14 + s * 2), start = sub.readUInt16BE(16 + n * 2 + s * 2);
        const delta = sub.readInt16BE(16 + n * 4 + s * 2), range = sub.readUInt16BE(16 + n * 6 + s * 2);
        for (let c = start; c <= end && c !== 0xffff; c++) {
          const g = range === 0 ? (c + delta) & 0xffff : sub.readUInt16BE(16 + n * 6 + s * 2 + range + (c - start) * 2);
          if (g) have.add(c);
        }
      }
    }
  }
  return have;
}
