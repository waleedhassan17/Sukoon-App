/**
 * Writes the Mushaf's own text into the verses the app quotes in its code: the emotion
 * screens' verses, the Insights quotes, the closing cards, the Settings preview. Each becomes
 * the bundled Indo-Pak text of its words (lib/mushafService mushafQuote), so no quote is
 * typed by hand:
 *
 *   npx sucrase-node tools/quote-quran.ts
 *
 * A quote is an object literal with an `arabic: '…'` string and `surah` / `ayah` numbers (or a
 * "(surah:ayah)" reference). Its string may be typed in any spelling to find the words; the
 * tool replaces it, and fails on a quote whose words are not in that ayah.
 * __tests__/typedVerses.test.ts checks that every quote is what this writes.
 */
import * as fs from 'fs';
import * as path from 'path';
import { mushafQuote } from '../lib/mushafService';

const ROOT = path.resolve(__dirname, '..');

/** The files that quote the Quran in code. */
export const QUOTE_FILES = [
  'lib/staticVerses.ts',
  'lib/emotionService.ts',
  'lib/quranService.ts',
  'app/insights.tsx',
  'app/(tabs)/index.tsx',
  'app/(tabs)/settings.tsx',
  'app/(tabs)/saved.tsx',
];

export interface Quote {
  file: string;
  surah: number;
  ayah: number;
  arabic: string;
  /** Where the string's text starts and ends in the file. */
  start: number;
  end: number;
}

const ARABIC = /arabic: '((?:[^'\\]|\\.)*)'/;

/** Every quote in a file's source. */
export function findQuotes(file: string, src: string): Quote[] {
  const out: Quote[] = [];
  for (const m of src.matchAll(/\{[^{}]*\}/g)) {
    const obj = m[0];
    const ar = ARABIC.exec(obj);
    if (!ar || !/[\u0621-\u064A]/.test(ar[1])) continue;
    const surah = /\bsurah: (\d+)/.exec(obj);
    const ayah = /\bayah: (\d+)/.exec(obj);
    const ref = /\((\d+):(\d+)\)/.exec(obj);
    const [s, a] = surah && ayah ? [surah[1], ayah[1]] : ref ? [ref[1], ref[2]] : [];
    if (!s) throw new Error(`${file}: a verse with no surah:ayah: ${obj.slice(0, 80)}`);
    const start = m.index! + ar.index + 'arabic: \''.length;
    out.push({ file, surah: Number(s), ayah: Number(a), arabic: ar[1], start, end: start + ar[1].length });
  }
  return out;
}

function main() {
  let changed = 0;
  let total = 0;
  for (const file of QUOTE_FILES) {
    const p = path.join(ROOT, file);
    let src = fs.readFileSync(p, 'utf8');
    // From the end, so earlier offsets stay right.
    for (const q of findQuotes(file, src).reverse()) {
      total++;
      const text = mushafQuote(q.surah, q.arabic, q.ayah);
      if (!text) throw new Error(`${file}: ${q.surah}:${q.ayah} "${q.arabic}" is not (once) in that ayah`);
      if (text !== q.arabic) {
        src = src.slice(0, q.start) + text + src.slice(q.end);
        changed++;
      }
    }
    fs.writeFileSync(p, src);
  }
  console.log(`${total} quotes, ${changed} rewritten in the Mushaf's text.`);
}

if (require.main === module) main();
