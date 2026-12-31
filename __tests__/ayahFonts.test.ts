/**
 * The Daily Ayah looks the same wherever it appears: the home-screen widget
 * sets the verse in the font the app itself uses (the Home card, the Quran
 * reader), and the build ships that font to the widget.
 *
 * The widget used UthmanicHafs while the rest of the app used AlQalamQuran, so
 * the same verse looked different on the home screen and in the app. And 37 of
 * the Urdu translations held letters stored as presentation forms, which Jameel
 * Noori Nastaleeq has no glyphs for, so those letters came out in another font.
 */
import * as fs from 'fs';
import * as path from 'path';
import { AYAH_ARABIC_FONT, AYAH_URDU_FONT } from '../lib/widgetView';
import { hasPresentationLetters } from '../lib/quranText';
import { fontCodePoints } from './helpers/fontCmap';

const ROOT = path.join(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

/** The fontFamily of a named style in a screen's StyleSheet. */
function styleFont(file: string, style: string): string | undefined {
  const m = new RegExp(`\\b${style}:\\s*{[^}]*fontFamily:\\s*'([^']+)'`).exec(read(file));
  return m?.[1];
}

describe('the Daily Ayah fonts', () => {
  it('the widget sets the verse in the same font as the Home card and the reader', () => {
    expect(styleFont('app/(tabs)/index.tsx', 'ayahArabic')).toBe(AYAH_ARABIC_FONT);
    expect(read('app/quran/[surah].tsx')).toContain(`fontFamily: '${AYAH_ARABIC_FONT}'`);
    expect(AYAH_ARABIC_FONT).toBe('AlQalamQuran');
  });

  it('the widget writes Urdu in the same Nastaliq as the Home card', () => {
    expect(styleFont('app/(tabs)/index.tsx', 'ayahUrdu')).toBe(AYAH_URDU_FONT);
  });

  it('the build ships both fonts to the widget (it can only load fonts packed into the app)', () => {
    const plugin = JSON.parse(read('app.json')).expo.plugins
      .find((p: unknown) => Array.isArray(p) && p[0] === 'react-native-android-widget');
    const fonts: string[] = plugin[1].fonts;
    for (const name of [AYAH_ARABIC_FONT, AYAH_URDU_FONT]) {
      expect(fonts).toContain(`./assets/fonts/${name}.ttf`);
      expect(fs.existsSync(path.join(ROOT, 'assets/fonts', `${name}.ttf`))).toBe(true);
    }
  });
});

describe('every character of the daily list is in the font it is drawn in', () => {
  const { ayahs } = JSON.parse(read('assets/content/daily-ayahs.json')) as { ayahs: { surah: number; ayah: number; arabic: string; en: string; ur: string }[] };

  /** Characters of `field` the font has no glyph for, with the verses they occur in. */
  function missing(font: string, field: 'arabic' | 'ur'): string[] {
    const cps = fontCodePoints(path.join(ROOT, 'assets/fonts', `${font}.ttf`));
    const out = new Set<string>();
    for (const a of ayahs) {
      for (const ch of a[field]) {
        if (ch.trim() && !cps.has(ch.codePointAt(0)!)) {
          out.add(`U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')} in ${a.surah}:${a.ayah}`);
        }
      }
    }
    return [...out];
  }

  it('the Arabic, in AlQalamQuran', () => {
    expect(missing(AYAH_ARABIC_FONT, 'arabic')).toEqual([]);
  });

  it('the Urdu, in Jameel Noori Nastaleeq', () => {
    expect(missing(AYAH_URDU_FONT, 'ur')).toEqual([]);
  });

  it('no translation holds presentation-form letters', () => {
    expect(ayahs.filter((a) => hasPresentationLetters(a.ur) || hasPresentationLetters(a.en)).map((a) => `${a.surah}:${a.ayah}`)).toEqual([]);
  });
});
