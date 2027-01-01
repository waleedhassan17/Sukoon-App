/**
 * The tokens of every ayah line of a bundled Mushaf layout (lib/indoPak.ts), shared by
 * tools/dump-quran-tokens.ts (which feeds tools/build-quran-metrics.py) and the tests, with a
 * hash that assets/mushaf/metrics.json records: a test fails when the layouts or the tokenizer
 * change and the metrics were not measured again.
 */
import { createHash } from 'crypto';
import { printedLine, tokenizeIndoPak, type SplitWords } from '../lib/indoPak';

export type TokenRow = [page: number, tokens: [kind: string, text: string][]];

interface LayoutLike {
  totalPages: number;
  pages: Record<string, { t: string; w?: string }[]>;
}

export function mushafTokenRows(layout: LayoutLike, split: SplitWords): TokenRow[] {
  const rows: TokenRow[] = [];
  for (let p = 1; p <= layout.totalPages; p++) {
    for (const r of layout.pages[String(p)] || []) {
      if (r.t !== 'a') continue;
      // As the page draws it (components/quran/QuranLine via app/quran/mushaf.tsx): no ۞.
      rows.push([p, printedLine(tokenizeIndoPak(r.w || '', split)).map((t) => [t.kind[0], t.text] as [string, string])]);
    }
  }
  return rows;
}

export function tokenHash(rows: TokenRow[]): string {
  return createHash('sha1').update(JSON.stringify(rows)).digest('hex');
}
