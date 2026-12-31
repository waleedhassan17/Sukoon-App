/**
 * The code points a TrueType font has glyphs for (cmap formats 4 and 12), read
 * straight from the file so a test can check text against the font it is drawn in.
 */
import * as fs from 'fs';

export function fontCodePoints(file: string): Set<number> {
  const b = fs.readFileSync(file);
  const tables = new Map<string, number>();
  for (let i = 0, n = b.readUInt16BE(4); i < n; i++) {
    const at = 12 + 16 * i;
    tables.set(b.toString('latin1', at, at + 4), b.readUInt32BE(at + 8));
  }
  const cmap = tables.get('cmap');
  if (cmap == null) throw new Error(`${file}: no cmap`);
  const cps = new Set<number>();
  for (let i = 0, n = b.readUInt16BE(cmap + 2); i < n; i++) {
    const sub = cmap + b.readUInt32BE(cmap + 4 + 8 * i + 4);
    const format = b.readUInt16BE(sub);
    if (format === 4) {
      const segX2 = b.readUInt16BE(sub + 6);
      const ends = sub + 14, starts = ends + segX2 + 2, deltas = starts + segX2, offsets = deltas + segX2;
      for (let k = 0; k < segX2 / 2; k++) {
        const start = b.readUInt16BE(starts + 2 * k), end = b.readUInt16BE(ends + 2 * k);
        const delta = b.readInt16BE(deltas + 2 * k), ro = b.readUInt16BE(offsets + 2 * k);
        for (let c = start; c <= end && c !== 0xffff; c++) {
          let g = ro === 0 ? (c + delta) & 0xffff : b.readUInt16BE(offsets + 2 * k + ro + 2 * (c - start));
          if (ro !== 0 && g !== 0) g = (g + delta) & 0xffff;
          if (g !== 0) cps.add(c);
        }
      }
    } else if (format === 12) {
      for (let k = 0, groups = b.readUInt32BE(sub + 12); k < groups; k++) {
        const at = sub + 16 + 12 * k;
        for (let c = b.readUInt32BE(at); c <= b.readUInt32BE(at + 4); c++) cps.add(c);
      }
    }
  }
  return cps;
}
