/**
 * The Indo-Pak text of the bundled Mushaf (quran.com / QUL text_indopak) as lib/indoPak.ts
 * prepares it for AlQalamQuran. Every character of both layouts must be one the adapter knows
 * what to do with, so nothing new can slip through and draw wrongly on the phone.
 */
import { join } from 'path';

import layout15 from '../assets/mushaf/layout-15.json';
import layout16 from '../assets/mushaf/layout-16.json';
import splitJson from '../assets/mushaf/indopak-split-words.json';
import {
  FORMATTING_CHARS,
  SIGN_CHARS,
  indoPakPlainWords,
  indoPakWord,
  tokenizeIndoPak,
  urduDigits,
  type QuranToken,
} from '../lib/indoPak';
import { fontCodePoints } from './helpers/fontCmap';

type Layout = { totalPages: number; pages: Record<string, { t: string; n?: number; w?: string }[]> };
const layouts: [number, Layout][] = [[15, layout15 as Layout], [16, layout16 as Layout]];
const split = new Set(splitJson.splitWords);
const font = fontCodePoints(join(__dirname, '..', 'assets', 'fonts', 'AlQalamQuran.ttf'));

const LETTERS = /[\u0621-\u063A\u0641-\u064A\u066E\u066F\u0671-\u06D3\u06D5]/;
/** Marks the adapter keeps on their letter (tanween, harakat, small letters, iqlab, madd…). */
const LETTER_MARKS = /[\u0614\u064B-\u0657\u0670\u06DC\u06DF\u06E1\u06E2\u06E4\u06E6\u06E8\u06EB\u06ED\uE003\uE004]/;
const TATWEEL = '\u0640';
/** 4:4 writes the final alef of مَّرِیۡٓـــٴًﺎ as a presentation form; AlQalamQuran draws it after the tatweel. */
const FINAL_ALEF = '\uFE8E';

function lines(layout: Layout): string[] {
  const out: string[] = [];
  for (let p = 1; p <= layout.totalPages; p++) {
    for (const r of layout.pages[String(p)]) if (r.t === 'a') out.push(r.w || '');
  }
  return out;
}

const words = (toks: QuranToken[]) => toks.filter((t) => t.kind === 'word').map((t) => t.text);

describe.each(layouts)('%i-line text: every character classified', (_, layout) => {
  const all = lines(layout).join(' ');

  it('is a letter, a mark kept on its letter, a stop sign, formatting, a digit or a space', () => {
    const unknown = new Set<string>();
    for (const ch of all) {
      const cp = ch.codePointAt(0)!;
      const known =
        ch === ' ' || ch === TATWEEL || ch === FINAL_ALEF || LETTERS.test(ch) || LETTER_MARKS.test(ch) ||
        SIGN_CHARS.includes(cp) || FORMATTING_CHARS.includes(cp) || (cp >= 0x0660 && cp <= 0x0669);
      if (!known) unknown.add(`U+${cp.toString(16).toUpperCase().padStart(4, '0')}`);
    }
    expect([...unknown]).toEqual([]);
  });

  it('draws with glyphs AlQalamQuran has, once tokenized', () => {
    const missing = new Set<string>();
    for (const line of lines(layout)) {
      for (const t of tokenizeIndoPak(line, split)) {
        const text = t.kind === 'ayah' ? '\u06DD' + urduDigits(t.n) : t.text;
        for (const ch of text) if (!font.has(ch.codePointAt(0)!)) missing.add(ch);
      }
    }
    expect([...missing]).toEqual([]);
  });

  it('leaves no formatting, no sign inside a word and no word without letters', () => {
    const bad: string[] = [];
    for (const line of lines(layout)) {
      for (const t of tokenizeIndoPak(line, split)) {
        const text = t.text;
        if ([...text].some((c) => FORMATTING_CHARS.includes(c.codePointAt(0)!))) bad.push(`formatting: ${text}`);
        if (t.kind === 'word' && [...text].some((c) => SIGN_CHARS.includes(c.codePointAt(0)!))) bad.push(`sign in word: ${text}`);
        if (t.kind === 'word' && !LETTERS.test(text)) bad.push(`no letters: ${text}`);
        if (t.kind === 'word' && text.includes('\u06E1')) bad.push(`round jazm: ${text}`);
        if (t.kind === 'sign' && LETTERS.test(text)) bad.push(`letters in sign: ${text}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('numbers every ayah of every surah in order, 6,236 in all', () => {
    let surah = 0;
    let expected = 1;
    let count = 0;
    for (let p = 1; p <= layout.totalPages; p++) {
      for (const r of layout.pages[String(p)]) {
        if (r.t === 's') {
          expect(r.n).toBe(surah + 1);
          surah = r.n!;
          expected = 1;
        }
        if (r.t !== 'a') continue;
        for (const t of tokenizeIndoPak(r.w || '', split)) {
          if (t.kind !== 'ayah') continue;
          expect([surah, t.n]).toEqual([surah, expected]);
          expected++;
          count++;
        }
      }
    }
    expect(surah).toBe(114);
    expect(count).toBe(6236);
  });
});

describe('the two layouts', () => {
  it('hold the same text: same words, signs and ayah numbers in the same order', () => {
    // Words compared by their letters and marks alone: the 16-line edition breaks a line inside
    // a word three times (وَ | يُعَذِّبُ 3:129, وَّ | لَا 2:254, وَ | لَا 2:255), the 15-line not.
    const stream = (layout: Layout) =>
      lines(layout)
        .flatMap((l) => tokenizeIndoPak(l, split).map((t) => (t.kind === 'word' ? t.text.replace(/ /g, '') : `|${t.kind}:${t.text}|`)))
        .join('');
    const a = stream(layout15 as Layout);
    const b = stream(layout16 as Layout);
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    expect([i, a.slice(i, i + 20)]).toEqual([a.length, '']);
    expect(b.length).toBe(a.length);
  });
});

describe('tokenizeIndoPak', () => {
  const kinds = (text: string, s?: Set<string>) => tokenizeIndoPak(text, s).map((t) => [t.kind, t.text]);

  it('removes formatting so marks stay on their letters', () => {
    // مُحِيۡطٌ + ZWSP + iqlab meem: one word, the meem on the tanween's letter.
    const [t] = tokenizeIndoPak('\u0645\u064F\u062D\u0650\u064A\u06E1\u0637\u064C\u200B\u06E2');
    expect(t).toEqual({ kind: 'word', text: '\u0645\u064F\u062D\u0650\u064A\u0652\u0637\u064C\u06E2' });
  });

  it('draws jazm with the Pakistani curl (U+0652)', () => {
    expect(indoPakWord('\u062A\u0650\u0644\u06E1\u0643\u064E')).toBe('\u062A\u0650\u0644\u0652\u0643\u064E');
  });

  it('makes a stop sign on a word or after a space a token of its own', () => {
    const word = '\u0639\u064E\u0644\u064E\u064A\u06E1\u0647\u0650';
    expect(kinds(`${word}\u200B\u06D9 \u0641\u064E`)).toEqual([
      ['word', '\u0639\u064E\u0644\u064E\u064A\u0652\u0647\u0650'], ['sign', '\u06D9'], ['word', '\u0641\u064E'],
    ]);
    expect(kinds(`${word} \u0615 \u0641\u064E`).map((k) => k[0])).toEqual(['word', 'sign', 'word']);
  });

  it('keeps signs written together as one token (they are stacked)', () => {
    expect(kinds('\u0631\u064E \u06DB\u06DA \u0641\u0650').map((k) => k[0])).toEqual(['word', 'sign', 'word']);
    expect(kinds('\u0631\u064E \u06DB\u06DA \u0641\u0650')[1][1]).toBe('\u06DB\u06DA');
  });

  it('gives a mark stored after a sign back to its word', () => {
    // الدِّمَآء + ۚ + fatha: the fatha belongs on the hamza, before the sign.
    const toks = tokenizeIndoPak('\u0627\u0644\u062F\u0651\u0650\u0645\u064E\u0622\u0621\u06DA\u064E');
    expect(toks).toEqual([
      { kind: 'word', text: '\u0627\u0644\u062F\u0651\u0650\u0645\u064E\u0622\u0621\u064E' },
      { kind: 'sign', text: '\u06DA' },
    ]);
  });

  it('attaches a mark standing alone after a space to the word before', () => {
    expect(words(tokenizeIndoPak('\u0631\u064E\u0621\u064F\u0648\u0641\u064C \u06E2'))).toEqual([
      '\u0631\u064E\u0621\u064F\u0648\u0641\u064C\u06E2',
    ]);
  });

  it('reads Arabic-Indic digits as an ayah number and drops tokens of formatting alone', () => {
    // The number's text is the ornament with Urdu digits, which AlQalamQuran draws.
    expect(tokenizeIndoPak('\u0641\u064E \uFEFF\uFEFF \u0662\u0663')).toEqual([
      { kind: 'word', text: '\u0641\u064E' },
      { kind: 'ayah', n: 23, text: '\u06DD\u06F2\u06F3' },
    ]);
  });

  it('keeps a word written in two pieces as one, with its narrow space', () => {
    const s = new Set(['\u0648\u064E \u064A\u064F\u0642\u0650\u064A\u06E1\u0645\u064F\u0648\u06E1\u0646\u064E']);
    expect(words(tokenizeIndoPak('\u0648\u064E \u064A\u064F\u0642\u0650\u064A\u06E1\u0645\u064F\u0648\u06E1\u0646\u064E', s))).toEqual([
      '\u0648\u064E \u064A\u064F\u0642\u0650\u064A\u0652\u0645\u064F\u0648\u0652\u0646\u064E',
    ]);
  });

  it('starts the next word at a zero-width space between letters (3:50, 49:10)', () => {
    // عَلَيۡكُمۡ​وَ جِئۡتُكُمۡ: the وَ belongs to جِئۡتُكُمۡ, not joined to the م before it.
    const w = words(tokenizeIndoPak('\u0639\u0644\u064A\u0643\u0645\u200B\u0648\u064E \u062C\u0626\u062A\u0643\u0645'));
    expect(w).toEqual(['\u0639\u0644\u064A\u0643\u0645', '\u0648\u064E \u062C\u0626\u062A\u0643\u0645']);
  });

  it('ignores a zero-width space at the start of a word', () => {
    expect(words(tokenizeIndoPak('\u0661 \u200B\u0644\u064E\u064A\u0633 \u0641\u064E'))).toEqual([
      '\u0644\u064E\u064A\u0633', '\u0641\u064E',
    ]);
  });

  it('finds the two places the source writes it so, in both layouts', () => {
    const between = /[\u0621-\u06FF]\u200B(?=[\u0621-\u063A\u0641-\u064A\u0671-\u06D3])/;
    for (const [, layout] of layouts) {
      const hits = lines(layout).filter((l) => between.test(l));
      expect(hits.length).toBe(2);
      for (const l of hits) expect(words(tokenizeIndoPak(l, split)).some((w) => w.startsWith('\u0648\u064E '))).toBe(true);
    }
  });

  it('plain words: one string without signs or numbers, for places that hold only text', () => {
    expect(indoPakPlainWords('\u0641\u064E \u06D9 \u0642\u064E \u0661')).toBe('\u0641\u064E \u0642\u064E');
  });
});

describe('urduDigits', () => {
  it('writes ayah numbers in Urdu digits, which AlQalamQuran draws', () => {
    expect(urduDigits(286)).toBe('\u06F2\u06F8\u06F6');
    expect(urduDigits('\u0661\u0669')).toBe('\u06F1\u06F9');
    for (let d = 0; d < 10; d++) expect(font.has(0x06f0 + d)).toBe(true);
  });
});

describe('quirks of the source text', () => {
  const rowsOf = (layout: Layout) =>
    Object.values(layout.pages).flatMap((rows) => rows.filter((r) => r.t === 'a').map((r) => r.w || ''));

  it.each(layouts)('%i-line: the alif written after ز in 25:50 is left out, and no word is a lone alif', (_, layout) => {
    const rows = rowsOf(layout);
    const raw = rows.filter((w) => w.includes('\uE01A\u0627'));
    expect(raw).toHaveLength(1); // 25:50, as quran.com writes it
    const toks = tokenizeIndoPak(raw[0], split);
    const z = toks.findIndex((t) => t.text === '\uE01A');
    expect(z).toBeGreaterThan(0);
    expect(toks[z + 1]).toMatchObject({ kind: 'word' });
    expect(toks[z + 1].text.startsWith('\u0641')).toBe(true); // فَاَبٰۤى follows the sign
    for (const w of rows) expect(words(tokenizeIndoPak(w, split))).not.toContain('\u0627');
  });

  it.each(layouts)('%i-line: a lone وَ or فَ starts the next word, except at the end of a line', (_, layout) => {
    for (const w of rowsOf(layout)) {
      const toks = tokenizeIndoPak(w, split);
      toks.forEach((t, i) => {
        if (t.kind === 'word' && /^[\u0648\u0641]\u064E?$/.test(t.text)) expect(i).toBe(toks.length - 1);
      });
    }
  });

  it('joins the وَ of 109:5 to its word, as 109:3 and 109:4 are printed', () => {
    const rows = rowsOf(layout16 as Layout);
    const lone = rows.flatMap((w) => tokenizeIndoPak(w, split)).filter((t) => t.kind === 'word' && t.text.startsWith('\u0648\u064E \u0644\u064E\u0627'));
    expect(lone.length).toBeGreaterThan(0);
  });

  it('keeps two whole words apart where quran.com gives them as one item', () => {
    // tools/build-indopak-split-words.ts leaves out items that hold two words: three given apart
    // elsewhere (4:78, 59:4, 107:3) and six more (TWO_WORDS), and regroups 93:7 (PIECE_BACK).
    expect(splitJson.splitWords.length).toBe(2948);
  });

  it('draws each verse fixed so with as many words as quran.com\'s Uthmani text has', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { surahAyahs } = require('../lib/mushafService');
    const uthmaniWords: Record<string, number> = {
      '2:181': 14, '8:6': 12, '13:37': 20, '37:130': 4, '65:10': 16, '74:46': 4, '93:7': 3, '103:3': 9, '109:5': 5,
    };
    for (const [key, n] of Object.entries(uthmaniWords)) {
      const [s, a] = key.split(':').map(Number);
      for (const lines of [15, 16]) {
        const ayah = surahAyahs(s, lines).find((x: { n: number }) => x.n === a);
        const count = words(ayah.tokens).length;
        // 3:129-style breaks inside a word do not occur in these verses.
        expect(`${lines}-line ${key}: ${count}`).toBe(`${lines}-line ${key}: ${n}`);
      }
    }
  });
});

describe('words quran.com groups across a word boundary', () => {
  it('draws ضَآلًّا (93:7) as one word, and the word after it apart', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { surahAyahs } = require('../lib/mushafService');
    for (const lines of [15, 16]) {
      const ayah = surahAyahs(93, lines).find((a: { n: number }) => a.n === 7);
      const ws = words(ayah.tokens);
      expect(ws).toHaveLength(3); // وَوَجَدَكَ ضَآلًّا فَهَدٰى: three words, as in the Uthmani text
      expect(ws[1]).toContain(' '); // written in two pieces, kept as one word
      expect(ws[2]).not.toContain(' ');
    }
  });
});
