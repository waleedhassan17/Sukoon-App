/**
 * The 15- and 16-line pages as a printed Pakistani Mushaf sets them (app/quran/mushaf.tsx):
 * the para, page number and surah across the top in Arabic, the lines in a double rule with a
 * rule under each, a para's first line in a band, and the text in heavy strokes, drawn bold
 * only where AlQalamQuran itself can be (lib/quranBold).
 */
import * as fs from 'fs';
import * as path from 'path';
import { JUZ_LIST } from '../lib/juzData';
import {
  ayahSkeleton,
  getLayout,
  getPageRows,
  headerText,
  pageTokens,
  paraName,
  surahHeaderName,
} from '../lib/mushafService';

const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const MARKS = /[\u0610-\u061A\u0640\u064B-\u065F\u0670\u06D6-\u06ED\u200B-\u200F\u2060\uFEFF\uE000-\uF8FF]/;

describe('page header', () => {
  it("names each para by its opening words in the Mushaf's text, without marks", () => {
    expect(paraName(1)).toBe('الم');
    expect(paraName(3)).toBe('تلك الرسل');
    expect(paraName(12)).toBe('وما من دآبة'); // دَآ بَّةٍ, written in pieces, is one word here
    expect(paraName(16)).toBe('قال الم');
    expect(paraName(30)).toBe('عم');
    for (const j of JUZ_LIST) {
      const name = paraName(j.number);
      expect(name).not.toMatch(MARKS);
      // The same words as the para's traditional name, in the Mushaf's spelling.
      expect(ayahSkeleton(name)).toBe(ayahSkeleton(j.name));
    }
  });

  it('gives the surah without سورة and without marks', () => {
    expect(surahHeaderName('سُورَةُ ٱلْبَقَرَةِ')).toBe('البقرة');
    expect(surahHeaderName('سُورَةُ آلِ عِمۡرَانَ')).toBe('آل عمران');
    expect(surahHeaderName('سُورَةُ \u0627\u0653لِ عِمۡرَانَ')).toBe('آل عمران'); // madda as a mark
    expect(surahHeaderName('سُورَةُ \u0671\u0653لِ عِمۡرَانَ')).toBe('آل عمران');
    expect(surahHeaderName(undefined)).toBe('');
    expect(headerText('تِلۡكَ الرُّسُلُ​ؕ')).toBe('تلك الرسل');
  });

  it('puts the para on the left, the page number in the middle and the surah on the right', () => {
    const src = read('app/quran/mushaf.tsx');
    const header = src.slice(src.indexOf('<View style={styles.printHeader}>'), src.indexOf('</View>', src.indexOf('styles.printHeader}>')));
    const para = header.indexOf('paraName(juz)');
    const page = header.indexOf('urduDigits(pageNumber)');
    const surah = header.indexOf('urduDigits(surahNum)');
    expect(para).toBeGreaterThan(-1);
    expect(page).toBeGreaterThan(para);
    expect(surah).toBeGreaterThan(page);
    expect(src).toMatch(/printHeader: \{[^}]*direction: 'ltr'/);
  });
});

describe.each([15, 16])('%i-line para bands', (lines) => {
  const layout = getLayout(lines);
  it('mark a line that is the first of its para', () => {
    let bands = 0;
    layout.juzPages.forEach((page, j) => {
      if (getPageRows(layout, page)[0].t !== 'a') return; // opens with its surah's heading
      bands++;
      // The page before ends with the ayah before the para's first.
      const before = pageTokens(layout, page - 1).filter((r) => r.length).pop()!;
      const last = before[before.length - 1];
      expect(last).toEqual({ kind: 'ayah', n: JUZ_LIST[j].startAyah - 1, text: expect.any(String) });
    });
    expect(bands).toBe(22);
  });
});

describe('ruled page', () => {
  const src = read('app/quran/mushaf.tsx');
  it('frames the lines in a heavy and a thin rule, with a hairline under each line', () => {
    expect(src).toMatch(/frameOuter: \{[^}]*borderWidth: FRAME_OUTER, padding: FRAME_GAP/);
    expect(src).toMatch(/frameInner: \{[^}]*borderWidth: FRAME_INNER/);
    expect(src).toContain('(!last || isShort) && { borderBottomWidth: RULE }');
    expect(src).toContain('const RULE = StyleSheet.hairlineWidth;');
  });
  it('sets the text width from the frame it sits in', () => {
    expect(src).toContain('const TEXT_WIDTH = SW - 2 * (PAGE_PAD_X + FRAME_OUTER + FRAME_GAP + FRAME_INNER + LINE_PAD);');
    expect(src).toContain('const PAGE_CHROME = 2 * PAGE_PAD_Y + HEADER_H + 2 * (FRAME_OUTER + FRAME_GAP + FRAME_INNER);');
  });
  it('draws every line, heading Bismillah and Bismillah row bold', () => {
    expect(src.match(/<QuranLine[^>]*\bbold\b/gs)?.length).toBe(3);
  });
});

describe('bold Quran text', () => {
  const walk = (dir: string): string[] =>
    fs.readdirSync(path.join(__dirname, '..', dir), { withFileTypes: true }).flatMap((e) => {
      const p = `${dir}/${e.name}`;
      return e.isDirectory() ? walk(p) : /\.tsx?$/.test(e.name) && e.name !== 'qa-reader.tsx' ? [p] : [];
    });
  const sources = ['app', 'components'].flatMap(walk);

  it('never asks for 700 in AlQalamQuran directly (Android would draw the system font)', () => {
    const offenders: string[] = [];
    for (const f of sources) {
      for (const style of read(f).match(/\{[^{}]*\}/g) || []) {
        if (/AlQalamQuran|QURAN_FONT/.test(style) && /fontWeight: '(700|800|900|bold)'/.test(style)) offenders.push(`${f}: ${style.slice(0, 80)}`);
      }
    }
    expect(offenders).toEqual([]);
    expect(read('app/quran/[surah].tsx')).not.toMatch(/(isPlaying|playing) && \{ fontWeight: '700'/);
  });

  function loadBold(os: string, native: unknown) {
    let mod: typeof import('../lib/quranBold') | undefined;
    jest.isolateModules(() => {
      jest.doMock('react-native', () => ({ Platform: { OS: os } }));
      jest.doMock('../modules/sukoon-glance', () => ({ glanceNative: () => native }));
      mod = require('../lib/quranBold');
    });
    return mod!;
  }

  it('is bold on Android once AlQalamQuran is registered, and regular before', () => {
    expect(loadBold('android', { quranFontRegistered: () => true }).quranBoldStyle()).toEqual({ fontWeight: '700' });
    expect(loadBold('android', { quranFontRegistered: () => false }).quranBoldWeight()).toBeUndefined();
    expect(loadBold('android', { sync: () => true }).quranBoldStyle()).toEqual({}); // a binary before v1.5.2
    expect(loadBold('android', null).quranBoldStyle()).toEqual({});
    expect(loadBold('android', { quranFontRegistered: () => { throw new Error('gone'); } }).quranBoldStyle()).toEqual({});
    expect(loadBold('web', null).quranBoldWeight()).toBe('700');
    expect(loadBold('ios', null).quranBoldWeight()).toBeUndefined();
  });

  it('registers AlQalamQuran natively, under the name the app draws it with', () => {
    const kt = read('modules/sukoon-glance/android/src/main/java/expo/modules/sukoonglance/SukoonGlanceModule.kt');
    expect(kt).toContain('OnCreate { quranFont = registerQuranFont() }');
    expect(kt).toContain('ReactFontManager.getInstance().addCustomFont(QURAN_FONT, font)');
    expect(kt).toContain('const val QURAN_FONT = "AlQalamQuran"');
    expect(kt).toContain('Function("quranFontRegistered") { quranFont }');
    expect(read('components/quran/QuranLine.tsx')).toContain("export const QURAN_FONT = 'AlQalamQuran';");
  });
});
