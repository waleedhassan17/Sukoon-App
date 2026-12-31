/**
 * The Daily Ayah looks the same wherever it appears: the home-screen widget
 * sets the verse in the font the app itself uses (the Home card, the Quran
 * reader), and the build ships that font to the widget.
 *
 * The widget used UthmanicHafs while the rest of the app used AlQalamQuran, so
 * the same verse looked different on the home screen and in the app.
 */
import * as fs from 'fs';
import * as path from 'path';
import { AYAH_ARABIC_FONT, AYAH_URDU_FONT } from '../lib/widgetView';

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
