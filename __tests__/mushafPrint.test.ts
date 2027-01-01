/**
 * The 15- and 16-line pages as a printed Pakistani Mushaf sets them (app/quran/mushaf.tsx):
 * the para, page number and surah across the top in Arabic, the lines in a double rule with a
 * rule under each, a para's first line in a band, and the text in heavy strokes, drawn bold
 * only where AlQalamQuran itself can be (lib/quranBold).
 */
import * as fs from 'fs';
import * as path from 'path';
import { JUZ_LIST } from '../lib/juzData';
import { printedLine } from '../lib/indoPak';
import {
  ayahSkeleton,
  getLayout,
  getPageRows,
  headerText,
  pageTokens,
  buildPageSurahMap,
  headerSurahs,
  paraName,
  paraWords,
  surahHeaderName,
} from '../lib/mushafService';

const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
// Marks a header leaves out (the standing alif U+0670 stays, as printed: سبحٰن).
const MARKS = /[\u0610-\u061A\u0640\u064B-\u065F\u06D6-\u06ED\u200B-\u200F\u2060\uFEFF\uE000-\uF8FF]/;

describe('page header', () => {
  it("names each para by its opening words in the Mushaf's text, without marks", () => {
    expect(paraName(1)).toBe('الم');
    expect(paraName(3)).toBe('تلك الرسل');
    expect(paraName(12)).toBe('وما من دآبة'); // دَآ بَّةٍ, written in pieces, is one word here
    expect(paraName(16)).toBe('قال الم');
    expect(paraName(30)).toBe('عم');
    // The standing alif is printed in the header as in the text.
    expect(paraName(5)).toBe('والمحصنٰت');
    expect(paraName(15)).toBe('سبحٰن الذى');
    expect(paraName(29)).toBe('تبٰرك الذى');
    expect(paraName(9)).toBe('قال الملا');
    expect(paraName(6)).toBe('لا يحب الله');
    // The para list shows the same words with their marks, from the Mushaf, never typed.
    for (const j of [3, 12, 15, 30]) {
      expect(headerText(paraWords(j)).replace(/ (?=[^ ]*$)/, (m) => (j === 12 ? '' : m))).toBe(paraName(j));
      expect(paraWords(j)).toMatch(/[\u064B-\u0652]/); // with its vowels
    }
    expect(read('app/quran/parahs.tsx')).toContain('paraWords(item.number)');
    expect(paraName(28)).toBe('قد سمع الله');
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
    // No hamza seat on an alif, as a Pakistani Mushaf writes the names.
    expect(surahHeaderName('سُورَةُ ٱلۡأَنۡعَامِ')).toBe('الانعام');
    expect(surahHeaderName('سُورَةُ سَبَإٍ')).toBe('سبا');
    expect(surahHeaderName('سُورَةُ إِبۡرَاهِيمَ')).toBe('ابراهيم');
    expect(surahHeaderName('سُورَةُ ٱلرَّحۡمَٰنِ')).toBe('الرحمٰن');
    expect(surahHeaderName('سُورَةُ ٱلشُّورَىٰ')).toBe('الشورى');
    expect(headerText('تِلۡكَ الرُّسُلُ​ؕ')).toBe('تلك الرسل');
  });

  it('puts the surahs on the left, the page number in the middle and the para on the right', () => {
    // As both printed editions set every page (Taj 16-line p39: البقرة ٢ · ٣٩ · تلك الرسل ٣).
    const src = read('app/quran/mushaf.tsx');
    const header = src.slice(src.indexOf('<View style={styles.printHeader}>'), src.indexOf('</View>', src.indexOf('styles.printHeader}>')));
    const surah = header.indexOf('{surahLabel}');
    const page = header.indexOf('urduDigits(pageNumber)');
    const para = header.indexOf('{paraLabel}');
    expect(surah).toBeGreaterThan(-1);
    expect(page).toBeGreaterThan(surah);
    expect(para).toBeGreaterThan(page);
    expect(src).toMatch(/printHeader: \{[^}]*direction: 'ltr'/);
  });

  it('leaves the hizb sign ۞ out of a page line, as printed (the reader still draws it)', () => {
    const l16 = getLayout(16);
    const first = pageTokens(l16, 38)[0];
    expect(first[0]).toEqual({ kind: 'sign', text: '\u06DE' }); // quran.com's text opens para 3 with it
    expect(printedLine(first).some((t) => t.text.includes('\u06DE'))).toBe(false);
    expect(printedLine(first).length).toBe(first.length - 1);
    expect(read('app/quran/mushaf.tsx')).toContain('tokens={printedLine(tokens)}');
    const metrics = JSON.parse(read('assets/mushaf/metrics.json'));
    expect(metrics.signs['\u06DE']).toHaveLength(5);
  });

  it('names every surah that begins on the page, else the one it continues', () => {
    const l15 = getLayout(15);
    const l16 = getLayout(16);
    expect(headerSurahs(l15, 603, buildPageSurahMap(l15))).toEqual([95, 96]); // التين ٩٥ العلق ٩٦
    expect(headerSurahs(l15, 106, buildPageSurahMap(l15))).toEqual([5]); // المآئدة, not النساء
    expect(headerSurahs(l16, 547, buildPageSurahMap(l16))).toEqual([109, 110, 111, 112]);
    expect(headerSurahs(l16, 45, buildPageSurahMap(l16))).toEqual([3]);
    expect(headerSurahs(l16, 38, buildPageSurahMap(l16))).toEqual([2]);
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

  // 600 and up: the system font before AlQalamQuran is registered, emboldened after it.
  it('never asks for 700 in AlQalamQuran directly (Android would draw the system font)', () => {
    const offenders: string[] = [];
    for (const f of sources) {
      for (const style of read(f).match(/\{[^{}]*\}/g) || []) {
        if (/AlQalamQuran|QURAN_FONT/.test(style) && /fontWeight: '(600|700|800|900|bold)'/.test(style)) offenders.push(`${f}: ${style.slice(0, 80)}`);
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
