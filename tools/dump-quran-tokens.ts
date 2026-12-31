/**
 * Prints the tokens of every Mushaf line (lib/indoPak.ts), as JSON on stdout, for
 * tools/build-quran-metrics.py to measure in AlQalamQuran:
 *   { "15": [[page, [[kind, text], ...]], ...], "16": [...], "hash": { "15": sha1, "16": sha1 } }
 *   kind: w(ord) s(ign) a(yah)
 */
import * as fs from 'fs';
import * as path from 'path';
import { mushafTokenRows, tokenHash, type TokenRow } from './quranTokens';

const DIR = path.resolve(__dirname, '../assets/mushaf');
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
const split = new Set<string>(read('indopak-split-words.json').splitWords);

const out: Record<string, TokenRow[] | Record<string, string>> = {};
const hash: Record<string, string> = {};
for (const lines of [15, 16]) {
  const rows = mushafTokenRows(read(`layout-${lines}.json`), split);
  out[String(lines)] = rows;
  hash[String(lines)] = tokenHash(rows);
}
out.hash = hash;
process.stdout.write(JSON.stringify(out));
