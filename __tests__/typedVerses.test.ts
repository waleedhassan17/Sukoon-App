/**
 * Verses quoted in the code (the emotion screens, Insights, the closing cards, the Settings
 * preview) have no source of their own, so each must be the Mushaf's text of its words:
 * tools/quote-quran.ts writes them from the bundled Indo-Pak Mushaf (lib/mushafService
 * mushafQuote), and this holds every one to it. Where quran.com's text_indopak of the verse is
 * in fixtures/quran-indopak.json (fetched, never retyped), the quote is checked against it too.
 * The English and Urdu of 13:28 and 65:3 are the matching sentence of the app's own
 * translations (Saheeh International, Junagarhi) as the reviewed daily list holds them.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

import list from '../assets/content/daily-ayahs.json';
import indopak from './fixtures/quran-indopak.json';
import { mushafQuote } from '../lib/mushafService';
import { findQuotes, QUOTE_FILES, type Quote } from '../tools/quote-quran';
import { fontCodePoints } from './helpers/fontCmap';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const arabicFont = fontCodePoints(join(root, 'assets', 'fonts', 'AlQalamQuran.ttf'));
const fixture = indopak.verses as Record<string, string>;

const quotes: Quote[] = QUOTE_FILES.flatMap((f) => findQuotes(f, read(f)));
const named = (q: Quote) => `${q.file} ${q.surah}:${q.ayah}`;

describe('verses quoted in the code', () => {
  it('finds every one', () => {
    const count = (file: string) => quotes.filter((q) => q.file === file).length;
    expect(QUOTE_FILES.map((f) => [f, count(f)])).toEqual([
      ['lib/staticVerses.ts', 30],
      ['lib/emotionService.ts', 16],
      ['lib/quranService.ts', 1],
      ['app/insights.tsx', 10],
      ['app/(tabs)/index.tsx', 1],
      ['app/(tabs)/settings.tsx', 2],
      ['app/(tabs)/saved.tsx', 1],
    ]);
  });

  it.each(quotes.map((q) => [named(q), q] as const))('%s is the Mushaf\'s text of its words', (_, q) => {
    expect(mushafQuote(q.surah, q.arabic, q.ayah)).toBe(q.arabic);
    for (const ch of q.arabic) expect([ch, arabicFont.has(ch.codePointAt(0)!)]).toEqual([ch, true]);
  });

  it('is quran.com\'s text_indopak, where the fixture has the verse (jazm drawn as AlQalamQuran\'s curl)', () => {
    const checked = quotes.filter((q) => fixture[`${q.surah}:${q.ayah}`]);
    expect(new Set(checked.map((q) => `${q.surah}:${q.ayah}`))).toEqual(new Set(['1:1', '13:28', '65:3']));
    for (const q of checked) {
      // lib/indoPak draws jazm U+06E1 as U+0652; the fetched text has no U+0652 of its own.
      const verse = fixture[`${q.surah}:${q.ayah}`];
      expect(verse).not.toContain('\u0652');
      expect([named(q), verse.includes(q.arabic.replace(/\u0652/g, '\u06E1'))]).toEqual([named(q), true]);
    }
  });

  it('keeps the stop sign printed after a sentence (فَهُوَ حَسۡبُهٗ ؕ): QuranText draws it', () => {
    for (const q of quotes.filter((x) => (x.surah === 65 && x.ayah === 3) || (x.surah === 13 && x.ayah === 28))) {
      expect([named(q), q.arabic.endsWith(' \u0615')]).toEqual([named(q), true]);
    }
  });

  it('the screens draw them with QuranText, which gives each sign a box of its own', () => {
    expect(read('app/(tabs)/index.tsx')).toMatch(/<QuranText\s+text=\{CLOSING_VERSE\.arabic\}/);
    expect(read('app/(tabs)/settings.tsx')).toMatch(/<QuranText\s+text=\{CLOSING_VERSE\.arabic\}/);
    expect(read('app/(tabs)/settings.tsx')).toMatch(/<QuranText\s+text=\{PREVIEW_VERSE\.arabic\}/);
    expect(read('app/(tabs)/saved.tsx')).toMatch(/<QuranText\s+text=\{CLOSING_VERSE\.arabic\}/);
    expect(read('app/insights.tsx')).toMatch(/<QuranText text=\{quote\.arabic\}/);
    expect(read('app/emotion-result.tsx')).toMatch(/<QuranText\s+text=\{verse\.arabic \|\| ''\}/);
    for (const f of ['app/(tabs)/index.tsx', 'app/(tabs)/settings.tsx', 'app/(tabs)/saved.tsx', 'app/insights.tsx']) {
      // No verse typed straight into a Text any more.
      expect([f, /<Text[^>]*>\s*[\u0621-\u064A][^<]*<\/Text>/.test(read(f).replace(/﷽/g, ''))]).toEqual([f, false]);
    }
  });

  it('the Mushaf pages draw jazm the Pakistani way too: their text goes through lib/indoPak.ts', () => {
    const src = read('app/quran/mushaf.tsx');
    expect(src).toMatch(/pageTokens\(layout, pageNumber\)/);
    expect(src).toMatch(/bismillahTokens\(\)/);
    expect(read('lib/mushafService.ts')).toMatch(/tokenizeIndoPak\(/);
  });
});

describe('the translations of 13:28 and 65:3 beside them', () => {
  const daily = (s: number, a: number) => list.ayahs.find((v) => v.surah === s && v.ayah === a)!;
  const field = (obj: string, name: string) => obj.match(new RegExp(`${name}: '((?:[^'\\\\]|\\\\.)*)'`))?.[1];

  it.each(
    QUOTE_FILES.flatMap((f) =>
      (read(f).match(/\{[^{}]*\}/g) || []).flatMap((obj) => {
        const q = findQuotes(f, obj)[0];
        const english = q && field(obj, 'english');
        if (!q || !english || !['13:28', '65:3'].includes(`${q.surah}:${q.ayah}`)) return [];
        return [[named(q), { q, english: english.replace(/^"|"$/g, ''), urdu: field(obj, 'urdu') }] as const];
      }),
    ),
  )('%s: the matching sentence', (_, { q, english, urdu }) => {
    const v = daily(q.surah, q.ayah);
    expect(v.en).toContain(english);
    if (urdu !== undefined) expect(v.ur).toContain(urdu);
  });

  it('the closing cards\' English', () => {
    const english = (file: string) =>
      read(file).match(/<Text style=\{styles\.closingEnglish\}>([\s\S]*?)<\/Text>/)![1]
        .replace(/\{'\\n'\}/g, ' ').replace(/\s+/g, ' ').trim().replace(/^"|"$/g, '');
    expect(daily(13, 28).en).toContain(english('app/(tabs)/index.tsx'));
    expect(daily(65, 3).en).toContain(english('app/(tabs)/settings.tsx'));
  });
});
