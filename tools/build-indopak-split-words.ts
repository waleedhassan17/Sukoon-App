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
 *
 * A few items join two whole words that the list gives apart everywhere else (اَيۡنَ مَا is one
 * item in 4:78 and two in eight other verses; شَدِيۡدُ الۡعِقَابِ, one in 59:4). The renderer
 * matches by text, so such an entry would glue the two words in every verse; it is left out,
 * and the words get an ordinary gap. An entry with a one-letter piece (ذٰ لِكَ, وَ لَا) is a
 * word written in pieces and stays.
 *
 * Once an item runs the end of a word into the next word (PIECE_BACK): ضَآلًّا in 93:7 is given
 * as two items, its first piece alone and its last piece with فَهَدٰى. Both printed editions
 * write ضَآلًّا whole and فَهَدٰى apart (checked 2027-01-01), so the piece goes back to its word.
 *
 * Some items hold two whole words (TWO_WORDS): each is a word of quran.com's Uthmani text, and
 * both printed editions set them apart with an ordinary gap (checked 2027-01-01). Most close a
 * run of shifted items, where a word written in two pieces took two places earlier in the
 * verse (اللّٰهُ اِلَيۡكُمۡ in 65:10, after الۡاَ | لۡبَابِ). They were found by matching every
 * word the renderer draws against the Uthmani words; their texts are left out.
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
/** Items (verse, 1-based place in it) whose first piece ends the item before. */
const PIECE_BACK = [{ key: '93:7', item: 3 }];
/** Items (verse, 1-based place in it) that hold two words. */
const TWO_WORDS = [
  { key: '8:6', item: 4 }, // the same item in 2:181 and 13:37
  { key: '37:130', item: 3 },
  { key: '65:10', item: 15 },
  { key: '74:46', item: 4 },
  { key: '103:3', item: 9 },
  { key: '109:5', item: 5 },
];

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
  const texts = list.map((w) => clean(w.text));
  for (const { key, item } of PIECE_BACK) {
    const i = list.findIndex((w) => w.key === key) + item - 1;
    const [piece, ...rest] = texts[i].split(' ');
    if (list[i]?.key !== key || list[i - 1]?.key !== key || !rest.length) throw new Error(`${key}: no item ${item} in two pieces`);
    texts[i - 1] = `${texts[i - 1]} ${piece}`;
    texts[i] = rest.join(' ');
    console.log(`  ${key}: «${piece}» goes back to its word: ${texts[i - 1]} | ${texts[i]}`);
  }
  list.forEach((w, i) => {
    const t = texts[i];
    const m = t.match(DETACHED_PREFIX);
    const next = list[i + 1];
    if (m && next && next.key === w.key) {
      add(m[1], w.key);
      add(`${m[2]} ${texts[i + 1]}`, w.key);
      console.log(`  ${w.loc}: «${m[2]}» given to the next word: ${m[2]} ${texts[i + 1]}`);
    } else {
      add(t, w.key);
    }
  });

  // Pieces given as separate items, consecutively, somewhere in the same verse order.
  const apart = new Set<string>();
  for (let i = 0; i < list.length; i++) {
    let seq = texts[i];
    for (let k = 1; k < 4 && i + k < list.length && list[i + k].key === list[i].key; k++) {
      seq += ` ${texts[i + k]}`;
      apart.add(seq);
    }
  }
  const letters = (piece: string) => (piece.match(/[\u0621-\u063A\u0641-\u064A\u0671-\u06D3]/g) || []).length;
  for (const t of [...split.keys()]) {
    if (apart.has(t) && t.split(' ').every((piece) => letters(piece) >= 2)) {
      console.log(`  «${t}»: two words, apart elsewhere (one item at ${split.get(t)!.join(', ')}); left out`);
      split.delete(t);
    }
  }

  for (const { key, item } of TWO_WORDS) {
    const i = list.findIndex((w) => w.key === key) + item - 1;
    const words = texts[i].split(' ').filter((piece) => letters(piece) >= 2);
    if (list[i]?.key !== key || words.length !== 2 || !split.has(texts[i])) throw new Error(`${key}: item ${item} is not two words in the list`);
    split.delete(texts[i]);
    console.log(`  «${texts[i]}» (${key}): two words; left out`);
  }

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
