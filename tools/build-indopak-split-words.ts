/**
 * Builds assets/mushaf/indopak-split-words.json: the Indo-Pak words that are written with a
 * space inside them.
 *
 *   TMPDIR=/dev/shm npx sucrase-node tools/build-indopak-split-words.ts
 *   (quran.com pages are cached in $QURANCOM_PAGES, see tools/qurancomPages.ts)
 *
 * The Mushaf layouts (assets/mushaf/layout-15/16.json) hold quran.com / QUL `text_indopak`,
 * which writes some words in two pieces at a letter that doesn't join the next one:
 * وَ يُقِيۡمُوۡنَ (2:3), ذٰ لِكُمۡ, بَلَاۤ ءٌ. A line only shows the space, so a reader
 * of the line can't tell such a space from the one between two words. quran.com's word list
 * can: each of these is one word there. The Mushaf view justifies lines by widening the
 * gaps between words, and must never widen the gap inside a word, so it keeps these words
 * whole (lib/indoPak.ts).
 *
 * The words come from quran.com's page data for the 16-line edition (mushaf 7), the word list
 * the layouts were built from (quran.com's verse text spaces a few words differently, e.g.
 * وَ هُمۡ in 51:44). Words are stored without the formatting characters lib/indoPak.ts
 * removes, and without the hizb sign ۞ quran.com writes in front of a word.
 *
 * Where that edition breaks a line inside a word after its detached وَ (3:129 ends a line with
 * يَّشَآءُ وَ and starts the next with يُعَذِّبُ), quran.com's list puts the وَ on the word
 * before. Kept as it is, that entry would take the وَ of وَ يَصۡرِفُهٗ in 24:43 too; so the وَ
 * is given to the word it starts.
 */

import * as fs from 'fs';
import * as path from 'path';
import { qcWords } from './qurancomPages';

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'assets/mushaf/indopak-split-words.json');
const FORMATTING = /[\u200B\u200F\u2002\u2003\uFEFF]/g;
/** quran.com puts the hizb sign ۞ in front of a word ("۞ قُلۡ", 3:15). */
const HIZB = /\u06DE\s*/g;
const clean = (s: string) => s.replace(FORMATTING, '').replace(HIZB, '').replace(/ +/g, ' ').trim();
/** A word's last piece that is the detached وَ or فَ of the next word. */
const DETACHED_PREFIX = /^(.+) ([\u0648\u0641]\u064E)$/;

async function main() {
  const words = await qcWords(7, 548);
  const verses = new Set(words.map((w) => w.key));
  if (verses.size !== 6236) throw new Error(`expected 6236 verses, got ${verses.size}`);
  const types = new Set(words.map((w) => w.type));
  types.delete('word');
  types.delete('end');
  if (types.size) throw new Error(`unexpected word types ${[...types]}`);

  const split = new Map<string, string[]>(); // word → first verse keys it was seen in
  const add = (t: string, key: string) => {
    if (!t.includes(' ')) return;
    const seen = split.get(t) || [];
    if (seen.length < 3) seen.push(key);
    split.set(t, seen);
  };
  const list = words.filter((w) => w.type === 'word');
  list.forEach((w, i) => {
    const t = clean(w.text);
    const m = t.match(DETACHED_PREFIX);
    const next = list[i + 1];
    if (m && next && next.key === w.key) {
      add(m[1], w.key);
      add(`${m[2]} ${clean(next.text)}`, w.key);
      console.log(`  ${w.loc}: «${m[2]}» given to the next word: ${m[2]} ${clean(next.text)}`);
    } else {
      add(t, w.key);
    }
  });

  const out = [...split.keys()].sort();
  fs.writeFileSync(
    OUT,
    JSON.stringify(
      {
        source: 'quran.com qdc page data, mushaf 7 (Indopak 16 lines), word text_indopak (QUL Indo-Pak); formatting characters removed',
        verses: verses.size,
        words: list.length,
        splitWords: out,
      },
      null,
      1,
    ) + '\n',
  );
  console.log(`${out.length} words written with a space inside, out of ${list.length}; e.g.`);
  out.slice(0, 5).forEach((w) => console.log(`  ${w}  (${split.get(w)!.join(', ')})`));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
