/**
 * Verses typed into screens and services have no source behind them, so hold every copy
 * of the ones below against the Mushaf. The Arabic is the Indo-Pak text as printed in
 * Pakistan (quran.com text_indopak, fetched into fixtures/quran-indopak.json, never
 * retyped). The English and Urdu are the matching sentence of the app's own translations
 * (Saheeh International, Junagarhi) as the reviewed daily list holds them.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

import list from '../assets/content/daily-ayahs.json';
import indopak from './fixtures/quran-indopak.json';
import { indoPakWord } from '../lib/indoPak';
import { fontCodePoints } from './helpers/fontCmap';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const arabicFont = fontCodePoints(join(root, 'assets', 'fonts', 'AlQalamQuran.ttf'));

type Key = '13:28' | '65:3';
interface Copy { where: string; key: Key; arabic: string; english: string; urdu?: string }

const mushaf = indopak.verses as Record<Key, string>;
const translation = (key: Key) => {
  const [s, a] = key.split(':').map(Number);
  return list.ayahs.find((v) => v.surah === s && v.ayah === a)!;
};

/** The closing card of a tab: <Text style={styles.closingArabic}> and friends. */
function card(file: string, key: Key): Copy {
  const src = read(file);
  const text = (style: string) => {
    const m = src.match(new RegExp(`<Text style=\\{[^}]*styles\\.${style}\\b[^>]*>([\\s\\S]*?)</Text>`));
    if (!m) throw new Error(`no styles.${style} in ${file}`);
    return m[1].replace(/\{'\\n'\}/g, ' ').replace(/\s+/g, ' ').trim();
  };
  expect(text('closingRef')).toMatch(new RegExp(`·\\s*${key}$`));
  return { where: file, key, arabic: text('closingArabic'), english: text('closingEnglish').replace(/^"|"$/g, '') };
}

/** Object literals that carry one of the verses: { surah, ayah | ref: '(s:a)', arabic, english, urdu }. */
function entries(file: string): Copy[] {
  const field = (obj: string, name: string) => obj.match(new RegExp(`${name}: '((?:[^'\\\\]|\\\\.)*)'`))?.[1];
  return (read(file).match(/\{[^{}]*\}/g) || []).flatMap((obj) => {
    const arabic = field(obj, 'arabic');
    const n = obj.match(/surah: (\d+),[\s\S]*?ayah: (\d+)/) || obj.match(/\((\d+):(\d+)\)/);
    const key = n && `${n[1]}:${n[2]}`;
    if (!arabic || (key !== '13:28' && key !== '65:3')) return [];
    return [{ where: file, key, arabic, english: field(obj, 'english')!.replace(/^"|"$/g, ''), urdu: field(obj, 'urdu') }];
  });
}

const copies: Copy[] = [
  card('app/(tabs)/settings.tsx', '65:3'),
  card('app/(tabs)/index.tsx', '13:28'),
  ...entries('app/insights.tsx'),
  ...entries('lib/quranService.ts'),
  ...entries('lib/staticVerses.ts'),
  ...entries('lib/emotionService.ts'),
];

describe('typed copies of 13:28 and 65:3', () => {
  it('finds every copy', () => {
    const count = (where: string) => copies.filter((c) => c.where === where).length;
    expect(count('app/insights.tsx')).toBe(1);
    expect(count('lib/quranService.ts')).toBe(1);
    expect(count('lib/staticVerses.ts')).toBe(3);
    expect(count('lib/emotionService.ts')).toBe(2);
  });

  it.each(copies.map((c) => [`${c.where} ${c.key}`, c] as const))('%s: Arabic is a whole sentence of the Mushaf', (_, c) => {
    // From the start of a sentence to the last word before its stop sign (ؕ, U+0615). The sign
    // itself stays out: Android draws nothing for it in AlQalamQuran (after a space, a no-break
    // space or on the letter, padded or not; checked on the emulator).
    // Jazm is drawn as U+0652, the Pakistani curl in AlQalamQuran (lib/indoPak.ts); the
    // fetched text writes it U+06E1 and has no U+0652 of its own, so mapping back is exact.
    const verse = mushaf[c.key];
    expect(verse).not.toContain('\u0652');
    expect(indoPakWord(c.arabic)).toBe(c.arabic);
    const sentence = c.arabic.replace(/\u0652/g, '\u06E1');
    expect(verse.startsWith(sentence) || verse.includes(`\u0615 ${sentence}`)).toBe(true);
    expect(verse).toContain(`${sentence} \u0615`);
    expect(c.arabic).not.toContain('\u0615');
    for (const ch of c.arabic) expect([ch, arabicFont.has(ch.codePointAt(0)!)]).toEqual([ch, true]);
  });

  it('the Mushaf pages draw jazm the Pakistani way too: their text goes through lib/indoPak.ts', () => {
    const src = read('app/quran/mushaf.tsx');
    expect(src).toMatch(/pageTokens\(layout, pageNumber\)/);
    expect(src).toMatch(/bismillahTokens\(\)/);
    expect(read('lib/mushafService.ts')).toMatch(/tokenizeIndoPak\(/);
  });

  it.each(copies.map((c) => [`${c.where} ${c.key}`, c] as const))('%s: translation is the matching sentence', (_, c) => {
    const v = translation(c.key);
    expect(v.en).toContain(c.english);
    if (c.urdu !== undefined) expect(v.ur).toContain(c.urdu);
  });
});
