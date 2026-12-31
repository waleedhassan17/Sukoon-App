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

/** Map every page → the surah it belongs to (carried over on continuation pages). */
export function buildPageSurahMap(layout: MushafLayout): Record<number, number> {
  const map: Record<number, number> = {};
  let current = 1;
  for (let p = 1; p <= layout.totalPages; p++) {
    const banner = layout.pages[String(p)]?.find((r) => r.t === 's' && r.n);
    if (banner?.n) current = banner.n;
    map[p] = current;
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

let bismillah: QuranToken[] | null = null;

/** The Bismillah as the Mushaf writes it (1:1, without its ayah number), for heading rows. */
export function bismillahTokens(): QuranToken[] {
  if (!bismillah) {
    const first = getPageRows(getLayout(16), 1).find((r) => r.t === 'a');
    bismillah = tokenizeIndoPak(first?.w || '').filter((t) => t.kind !== 'ayah');
  }
  return bismillah;
}
