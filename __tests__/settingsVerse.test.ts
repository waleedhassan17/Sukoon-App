/**
 * The verse at the foot of Settings is typed into the screen, so nothing else keeps it
 * true to the Mushaf. Hold it against the 65:3 entry of the bundled daily list: that
 * entry is copied from quran.com (Uthmani) and QuranEnc (Saheeh International) by
 * tools/build-daily-ayahs.ts and carries the list's review sign-off.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

import list from '../assets/content/daily-ayahs.json';
import { cleanUthmaniText } from '../lib/quranText';

const source = readFileSync(join(__dirname, '..', 'app', '(tabs)', 'settings.tsx'), 'utf8');

function textOf(style: string): string {
  const m = source.match(new RegExp(`<Text style=\\{[^}]*styles\\.${style}\\b[^>]*>([\\s\\S]*?)</Text>`));
  if (!m) throw new Error(`no <Text> with styles.${style} in settings.tsx`);
  return m[1].replace(/\{'\\n'\}/g, ' ').replace(/\s+/g, ' ').trim();
}

const verse = list.ayahs.find((a) => a.surah === 65 && a.ayah === 3)!;

describe('closing verse on Settings', () => {
  const arabic = textOf('closingArabic');

  it('is a run of words of At-Talaq 65:3, letter for letter as the reader shows it', () => {
    expect(verse).toBeDefined();
    expect(verse.arabic).toContain(arabic);
  });

  it('is in the form the app displays Quran text in', () => {
    // AlQalamQuran puts its own symbols on some Quran-mark code points (U+06E5, the small
    // waw of حَسْبُهُۥٓ, draws as a "وقفة" pause sign), which is why cleanUthmaniText drops
    // them. The card must already be its own clean form.
    expect(cleanUthmaniText(arabic)).toBe(arabic);
  });

  it('is written in the Uthmani script, not retyped in everyday spelling', () => {
    // ٱللَّهِ with alif wasla and the madd of حَسْبُهُٓ, as quran.com prints them.
    expect(arabic).toContain('\u0671\u0644\u0644');
    expect(arabic).not.toMatch(/(^|\s)\u0627\u0644\u0644/);
    expect(arabic.endsWith('\u0647\u064F\u0653')).toBe(true);
  });

  it("gives Saheeh International's words for that sentence and the right reference", () => {
    const english = textOf('closingEnglish').replace(/^"|"$/g, '');
    expect(verse.en).toContain(english);
    expect(textOf('closingRef')).toMatch(/·\s*65:3$/);
  });
});
