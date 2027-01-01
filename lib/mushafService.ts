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

// Relative paths, so build tools (sucrase-node, without the app's @/ alias) can load it too.
import { tokenizeIndoPak, type QuranToken, type SplitWords } from './indoPak';
import { JUZ_LIST } from './juzData';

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
    if (!cache16) cache16 = require('../assets/mushaf/layout-16.json') as MushafLayout;
    return cache16;
  }
  if (!cache15) cache15 = require('../assets/mushaf/layout-15.json') as MushafLayout;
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
 * The surahs a page's header names, as printed: every surah that begins on the page (التين ٩٥
 * العلق ٩٦), else the one the page continues.
 */
export function headerSurahs(layout: MushafLayout, pageNumber: number, pageSurahMap: Record<number, number>): number[] {
  const starts = getPageRows(layout, pageNumber).filter((r) => r.t === 's' && r.n).map((r) => r.n!);
  return starts.length ? starts : [pageSurahMap[pageNumber]];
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
    const data = require('../assets/mushaf/indopak-split-words.json') as { splitWords: string[] };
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
/** وَ, وَّ or فَ at the end of a line: the start of the next line's first word. */
const LINE_END_PREFIX = /^[\u0648\u0641][\u064E\u0651]*$/;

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
        toks[i].forEach((t, j) => {
          const prev = tokens[tokens.length - 1];
          if (t.kind === 'ayah') {
            ayahs.push({ n: t.n, tokens });
            tokens = [];
          } else if (j === 0 && t.kind === 'word' && prev?.kind === 'word' && LINE_END_PREFIX.test(prev.text)) {
            // The 16-line print breaks its line inside a word (وَ | يُعَذِّبُ 3:129, وَّ | لَا 2:254);
            // in flowing text it is one word, written whole.
            tokens[tokens.length - 1] = { kind: 'word', text: prev.text + t.text };
          } else {
            tokens.push(t);
          }
        });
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
 * An ayah's letters without vowels, marks, alifs or hamza seats: what the Uthmani, plain and
 * Indo-Pak spellings of the same words share (ٱلۡعَٰلَمِينَ and الۡعٰلَمِيۡنَ both give لعلمين). The
 * Indo-Pak text writes some letters in their Urdu forms (ک ی ہ ے ھ, ڪ for ك in a few words);
 * they count as the Arabic letter, as does ٮ, its ى inside a word.
 */
export function ayahSkeleton(text: string): string {
  return text
    // The ي the Uthmani text marks silent after إ (أَفَإِي۟ن, مَلَإِي۟هِ): the Indo-Pak writes a
    // hamza seat there (اَفَا۟ٮِٕنۡ, مَلَا۟ئِهٖ). Its other silent letters (أُو۟لَـٰٓئِكَ) both write.
    .replace(/(?<=\u0625[\u064B-\u0653\u0670]*)\u064A(?=[\u064B-\u0653\u0670]*\u06DF)/g, '')
    // The small noon the Uthmani text writes on a tatweel inside a word (نُـۨجِى, 21:88) is a noon
    // (the Indo-Pak نُـنۡجِى); elsewhere (اۨلۡحَقُّ) it is a tanween's, which neither text counts.
    .replace(/\u0640\u06E8/g, '\u0646')
    // A hamza seat, like ئ and ؤ: ٮ with a hamza written on it, or after a tatweel (تَطۡمَٮِٕنُّ,
    // الۡخٰطِٮـِٕيۡنَ); ى, ی or ي straight before ٕ or ٴ (امۡرِىٴٍ, وَاِيۡتَآىِٕ), not after a tatweel,
    // where it is the ي of the word (الّٰٓـىٴِ); و before ٴ (اللُّـؤۡلُـوٴِ). ٮ without a hamza is a
    // ى written without its tail inside a word (مَوۡلٰٮنَا for مَوْلَىٰنَا).
    .replace(/\u066E(?=\u0640*[\u064B-\u0653\u0656-\u065F\u0670]*[\u0654\u0655])/g, '')
    .replace(/(?<!\u0640)[\u0649\u064A\u06CC\u066E](?=[\u0655\u0674])|\u0648(?=[\u0655\u0674])/g, '')
    .replace(/\u066E/g, '\u064A')
    .replace(/[\u06A9\u06AA\u06AB]/g, '\u0643')
    .replace(/[\u0649\u06CC\u06D0\u06D2\u06D3]/g, '\u064A')
    .replace(/[\u0629\u06BE\u06C1\u06C2\u06C3\u06D5]/g, '\u0647')
    .replace(/[^\u0628-\u063A\u0641-\u064A]/g, '');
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

/** n in Arabic-Indic digits, as the Mushaf's text writes an ayah number (lib/indoPak reads it back). */
function ayahNumberText(n: number): string {
  return String(n).replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d)));
}

/**
 * Signs that mark the Mushaf's divisions, not the words: the rukūʿ ع (U+E022) closing a section
 * and the hizb ۞ opening a quarter. A quote leaves them out, and keeps a stop sign written
 * together with one (ؕ with ع, eleven times).
 */
const MUSHAF_MARKS = new Set(['\uE022', '\u06DE']);

/**
 * The Mushaf's own text for a quote of `surah`, ayah `first` (to `last`, for ayahs in a row): a
 * whole ayah or a run of its words, found by its letters (ayahSkeleton), so the quote may be
 * typed in any spelling, Uthmani, plain or Indo-Pak. The text runs from the quote's first word
 * to its last and keeps the signs between and the stop sign printed after it (the ؕ of
 * فَهُوَ حَسۡبُهٗ ؕ), but not the rukūʿ and hizb marks; ayahs after the first are numbered
 * between, as in the Mushaf. It is what QuranText draws. Null when the words are not in those ayahs, or are in them twice.
 */
export function mushafQuote(surah: number, quote: string, first: number, last = first): string | null {
  const key = ayahSkeleton(quote);
  const ayahs = surahAyahs(surah).filter((a) => a.n >= first && a.n <= last);
  if (!key || last < first || ayahs.length !== last - first + 1) return null;
  const toks: QuranToken[] = [];
  ayahs.forEach((a, i) => {
    if (i) toks.push({ kind: 'ayah', n: ayahs[i - 1].n, text: ayahNumberText(ayahs[i - 1].n) });
    toks.push(...a.tokens);
  });
  const words = toks.flatMap((t, i) => (t.kind === 'word' ? [{ i, skel: ayahSkeleton(t.text) }] : []));
  const hits: [number, number][] = [];
  for (let s = 0; s < words.length; s++) {
    if (!words[s].skel) continue; // a quote starts with a letter
    let acc = '';
    for (let e = s; e < words.length && key.startsWith(acc + words[e].skel); e++) {
      acc += words[e].skel;
      if (acc === key && words[e].skel) {
        hits.push([words[s].i, words[e].i]);
        break;
      }
    }
  }
  if (hits.length !== 1) return null;
  const [from] = hits[0];
  let [, to] = hits[0];
  while (toks[to + 1]?.kind === 'sign') to++;
  const quoted = toks.slice(from, to + 1).flatMap((t): QuranToken[] => {
    if (t.kind !== 'sign') return [t];
    const text = [...t.text].filter((ch) => !MUSHAF_MARKS.has(ch)).join('');
    return text ? [{ kind: 'sign', text }] : [];
  });
  return tokensText(quoted);
}

/** An ayah as a quote (the Daily Ayah, a share): the whole of it, without the rukūʿ and hizb marks. */
export function ayahQuote(surah: number, ayah: number): string | null {
  const a = surahAyahs(surah).find((x) => x.n === ayah);
  return a ? mushafQuote(surah, tokensText(a.tokens), ayah) : null;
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

/**
 * Arabic for a page's header, without vowels, as a Pakistani Mushaf prints it there (البقرة,
 * تلك الرسل, آل عمران, سبحٰن الذى): vowels, marks, stop signs, the Mushaf's own symbols and
 * formatting characters dropped; alif wasla, and an alif carrying a hamza (الأنعام, سبإ),
 * written as alif. The standing alif stays (it is a letter there: سبحٰن, تبٰرك). A madda
 * written as a mark on its letter (ا + ٓ) is first joined to it (آ), so it stays.
 */
export function headerText(text: string): string {
  return text
    .replace(/\u0671/g, '\u0627')
    .normalize('NFC')
    .replace(/[\u0623\u0625]/g, '\u0627')
    .replace(/[\u0610-\u061A\u0640\u064B-\u065F\u06D6-\u06ED\u08D3-\u08FF\u200B-\u200F\u2060\uFEFF\uE000-\uF8FF]/g, '')
    // Not on the name of Allah (the font's ligature, الله) or a final ى (الشورٰى is printed الشورى),
    // nor standing alone once its tatweel is gone.
    .replace(/\u0644\u0644\u0670\u0647/g, '\u0644\u0644\u0647')
    .replace(/\u0649\u0670/g, '\u0649')
    .replace(/(^|\s)\u0670+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * A para's opening words as the Mushaf writes them (تِلۡكَ الرُّسُلُ): as many as the para's
 * traditional name has (lib/juzData); the first para is named after Al-Baqarah's first word,
 * الٓمّٓ, as it is in print.
 */
function paraTokens(juz: number): QuranToken[] {
  const j = JUZ_LIST[juz - 1];
  if (!j) return [];
  const [surah, ayah] = juz === 1 ? [2, 1] : [j.startSurah, j.startAyah];
  const words = j.name.trim().split(/\s+/).length;
  const tokens = surahAyahs(surah).find((a) => a.n === ayah)?.tokens || [];
  return tokens.filter((t) => t.kind === 'word').slice(0, words);
}

/** A para's name with its marks, as the Mushaf writes its opening words (the para list). */
export function paraWords(juz: number): string {
  return tokensText(paraTokens(juz));
}

const paraNames = new Map<number, string>();

/** A para's name, as its page header prints it: its opening words without marks (تلك الرسل). */
export function paraName(juz: number): string {
  const hit = paraNames.get(juz);
  if (hit != null) return hit;
  // A word written in pieces (دَآ بَّةٍ) is one word in a header.
  const name = headerText(paraTokens(juz).map((t) => t.text.replace(/ /g, '')).join(' '));
  paraNames.set(juz, name);
  return name;
}

/** The surah's name for a page header: the name without سورة and without marks (البقرة). */
export function surahHeaderName(name: string | undefined): string {
  return headerText(name || '').replace(/^سورة\s*/, '');
}
