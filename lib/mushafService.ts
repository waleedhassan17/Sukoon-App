/**
 * MushafService — line-based Quran layout, served from BUNDLED JSON built from
 * the QUL layout databases the user provided (verified complete: 114/114 surahs,
 * contiguous word coverage):
 *   • assets/mushaf/layout-15.json → Indo-Pak 15-line (Qudratullah), 610 pages
 *   • assets/mushaf/layout-16.json → Indo-Pak 16-line (Taj Company), 548 pages
 *
 * Each page is a list of rows in print order:
 *   { t:'s', n }      → surah-name banner (n = surah number); in the 16-line edition most
 *                       headings are one line, the banner then carries the Bismillah too
 *   { t:'b' }         → Bismillah line
 *   { t:'a', c, w }   → an ayah text line (c=1 centred; w = Indo-Pak words with
 *                       ayah numbers as plain Arabic-Indic digits)
 *
 * Authentic printed page/line breaks: every full page has exactly 15 / 16 lines,
 * page 1 = Al-Fatiha, page 2 = Al-Baqarah opening. Line breaks, Bismillah rows and para pages
 * were checked against quran.com's data for the same editions by tools/fix-mushaf-lines.ts.
 */

import { tokenizeIndoPak, type QuranToken, type SplitWords } from '@/lib/indoPak';

export interface MushafRow {
  t: 's' | 'b' | 'a';
  n?: number;  // surah number (for 's' rows)
  c?: number;  // 1 = centred line (for 'a' rows)
  w?: string;  // line text (for 'a' rows)
}

export interface MushafLayout {
  linesPerPage: number;
  totalPages: number;
  name: string;
  juzPages: number[]; // juzPages[j-1] = first page of juz j in THIS layout
  pages: Record<string, MushafRow[]>;
}

let cache15: MushafLayout | null = null;
let cache16: MushafLayout | null = null;

export function getLayout(lines: number): MushafLayout {
  if (lines === 16) {
    if (!cache16) cache16 = require('@/assets/mushaf/layout-16.json') as MushafLayout;
    return cache16;
  }
  if (!cache15) cache15 = require('@/assets/mushaf/layout-15.json') as MushafLayout;
  return cache15;
}

export function getPageRows(layout: MushafLayout, pageNumber: number): MushafRow[] {
  return layout.pages[String(pageNumber)] || [];
}

/**
 * True when the surah banner at rows[i] must carry the Bismillah itself: a one-line heading
 * (16-line edition) has no Bismillah row after it. Every surah opens with the Bismillah except
 * Al-Fatiha, where it is ayah 1, and At-Tawbah.
 */
export function bannerHasBismillah(rows: MushafRow[], i: number): boolean {
  const r = rows[i];
  return r?.t === 's' && rows[i + 1]?.t !== 'b' && r.n !== 1 && r.n !== 9;
}

/**
 * Map every page → the surah it begins in: the surah of its first line, carried over from the
 * page before unless the page opens with a banner (p45 of the 16-line edition opens with the
 * end of Al-Baqarah, so it is Al-Baqarah's even though Aal-i-Imraan begins on it).
 */
export function buildPageSurahMap(layout: MushafLayout): Record<number, number> {
  const map: Record<number, number> = {};
  let current = 1;
  for (let p = 1; p <= layout.totalPages; p++) {
    const rows = layout.pages[String(p)] || [];
    map[p] = rows[0]?.t === 's' && rows[0].n ? rows[0].n : current;
    for (const r of rows) if (r.t === 's' && r.n) current = r.n;
  }
  return map;
}

/** The juz (para) number a page belongs to, using this layout's juz pages. */
export function juzForPage(layout: MushafLayout, pageNumber: number): number {
  let juz = 1;
  for (let j = 0; j < layout.juzPages.length; j++) {
    if (pageNumber >= layout.juzPages[j]) juz = j + 1;
    else break;
  }
  return juz;
}

let splitWords: SplitWords | null = null;

/**
 * Words the Indo-Pak text writes in two pieces with a space between letters (وَ يُقِيۡمُوۡنَ):
 * quran.com's word list, built by tools/build-indopak-split-words.ts. The tokenizer keeps
 * each as one word, so a justified line never opens a gap inside it.
 */
export function splitWordSet(): SplitWords {
  if (!splitWords) {
    const data = require('@/assets/mushaf/indopak-split-words.json') as { splitWords: string[] };
    splitWords = new Set(data.splitWords);
  }
  return splitWords;
}

const tokenCache = new Map<string, QuranToken[][]>();

/** A page's ayah lines as tokens (one list per row; banners and Bismillah give none), memoised. */
export function pageTokens(layout: MushafLayout, pageNumber: number): QuranToken[][] {
  const key = `${layout.linesPerPage}:${pageNumber}`;
  let rows = tokenCache.get(key);
  if (!rows) {
    rows = getPageRows(layout, pageNumber).map((r) => (r.t === 'a' ? tokenizeIndoPak(r.w || '', splitWordSet()) : []));
    tokenCache.set(key, rows);
  }
  return rows;
}

/** One ayah of the Mushaf: its number in the surah and its tokens, without the ayah number. */
export interface MushafAyah {
  n: number;
  tokens: QuranToken[];
}

const surahStartPage = new Map<string, Map<number, number>>();
const surahAyahCache = new Map<string, MushafAyah[]>();

/** The page each surah's banner is on, in this layout. */
function surahStarts(layout: MushafLayout): Map<number, number> {
  const key = String(layout.linesPerPage);
  let starts = surahStartPage.get(key);
  if (!starts) {
    starts = new Map();
    for (let p = 1; p <= layout.totalPages; p++) {
      for (const r of getPageRows(layout, p)) if (r.t === 's' && r.n && !starts.has(r.n)) starts.set(r.n, p);
    }
    surahStartPage.set(key, starts);
  }
  return starts;
}

/**
 * A surah's ayahs as the Mushaf writes them, read off its pages (16-line by default): every
 * token from the surah's banner to the next one, an ayah ending at its number. A sign written
 * just before the number (the ayah-end stop, the rukūʿ ع, ۩) is the ayah's; the hizb sign ۞
 * after a number opens the next one. Al-Fatiha's first ayah is its Bismillah. Memoised.
 */
export function surahAyahs(surah: number, lines = 16): MushafAyah[] {
  const layout = getLayout(lines);
  const key = `${layout.linesPerPage}:${surah}`;
  const hit = surahAyahCache.get(key);
  if (hit) return hit;
  const ayahs: MushafAyah[] = [];
  const start = surahStarts(layout).get(surah);
  if (start != null) {
    let tokens: QuranToken[] = [];
    let inSurah = false;
    pages: for (let p = start; p <= layout.totalPages; p++) {
      const rows = getPageRows(layout, p);
      const toks = pageTokens(layout, p);
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        if (r.t === 's') {
          if (inSurah) break pages;
          inSurah = r.n === surah;
          continue;
        }
        if (!inSurah || r.t !== 'a') continue;
        for (const t of toks[i]) {
          if (t.kind === 'ayah') {
            ayahs.push({ n: t.n, tokens });
            tokens = [];
          } else {
            tokens.push(t);
          }
        }
      }
    }
  }
  surahAyahCache.set(key, ayahs);
  return ayahs;
}

/**
 * An ayah's tokens as one string: words and signs with a space between, as the reader and the
 * share card take it (lib/indoPak tokenizes it back to the same tokens).
 */
export function tokensText(tokens: QuranToken[]): string {
  return tokens.map((t) => t.text).join(' ').replace(/ {2,}/g, ' ').trim();
}

/** Each ayah of a surah in the Indo-Pak text, by its number (1-based; index 0 unused). */
export function indoPakAyahTexts(surah: number): string[] {
  const out: string[] = [''];
  for (const a of surahAyahs(surah)) out[a.n] = tokensText(a.tokens);
  return out;
}

/**
 * An ayah's letters without vowels, marks, alifs or hamza seats: what the Uthmani and Indo-Pak
 * spellings of the same ayah share (ٱلۡعَٰلَمِينَ and الۡعٰلَمِيۡنَ both give لعلمين).
 */
export function ayahSkeleton(text: string): string {
  return text
    .replace(/\u0649/g, '\u064A')
    .replace(/\u0629/g, '\u0647')
    .replace(/[^\u0628-\u063A\u0641-\u064A]/g, '')
    .replace(/\u0627/g, '');
}

/**
 * The number of the ayah of `surah` whose text this is, in any spelling (a bookmark's saved
 * Arabic), or null when it matches none or more than one.
 */
export function ayahNumberOfText(surah: number, text: string): number | null {
  const key = ayahSkeleton(text);
  if (!key) return null;
  const hits = surahAyahs(surah).filter((a) => ayahSkeleton(tokensText(a.tokens)) === key);
  return hits.length === 1 ? hits[0].n : null;
}

let bismillah: QuranToken[] | null = null;

/** The Bismillah as the Mushaf writes it (1:1, without its ayah number), for heading rows. */
export function bismillahTokens(): QuranToken[] {
  if (!bismillah) {
    const first = getPageRows(getLayout(16), 1).find((r) => r.t === 'a');
    bismillah = tokenizeIndoPak(first?.w || '').filter((t) => t.kind !== 'ayah');
  }
  return bismillah;
}
