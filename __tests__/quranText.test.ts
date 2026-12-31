/**
 * The shared Quran text clean-up (lib/quranText.ts): one copy for the reader,
 * the bundled daily-ayah list and the widget, so a verse reads the same
 * everywhere.
 */

import {
  cleanQuranEncTranslation,
  cleanUthmaniText,
  hasPresentationLetters,
  indoPakForAlQalam,
  standardArabicLetters,
  stripHtmlFromTranslation,
} from '../lib/quranText';

describe('stripHtmlFromTranslation', () => {
  it('drops tags and decodes entities', () => {
    expect(stripHtmlFromTranslation('<span class="h">Allah</span> &amp; His &quot;Messenger&quot;&#39;s'))
      .toBe('Allah & His "Messenger"\'s');
  });

  it('collapses runs of spaces and trims', () => {
    expect(stripHtmlFromTranslation('  a <sup foot_note="1">1</sup>  b  ')).toBe('a 1 b');
  });

  it('is empty-safe', () => {
    expect(stripHtmlFromTranslation('')).toBe('');
  });
});

describe('cleanQuranEncTranslation', () => {
  it('removes QuranEnc footnote markers', () => {
    expect(cleanQuranEncTranslation('Allah - there is no deity except Him,[1] the Ever-Living.[2]'))
      .toBe('Allah - there is no deity except Him, the Ever-Living.');
  });

  it('treats null and undefined as empty', () => {
    expect(cleanQuranEncTranslation(null)).toBe('');
    expect(cleanQuranEncTranslation(undefined)).toBe('');
  });
});

describe('cleanUthmaniText', () => {
  it('keeps ordinary tashkeel', () => {
    const text = 'بِسْمِ ٱللَّهِ';
    expect(cleanUthmaniText(text)).toBe(text.normalize('NFC'));
  });

  it('strips the annotation marks that render as stray dots', () => {
    // U+06E1 small high dotless head of khah, U+06D6 small high ligature (stop sign)
    expect(cleanUthmaniText('قُلْ\u06E1 هُوَ\u06D6')).toBe('قُلْ هُوَ');
  });

  it('maps presentation forms back to standard letters', () => {
    expect(cleanUthmaniText('\uFB50')).toBe('\u0671');
  });
});

describe('indoPakForAlQalam', () => {
  it('draws every jazm with U+0652, the curl AlQalamQuran gives the Pakistani Mushaf', () => {
    expect(indoPakForAlQalam('\u062A\u0650\u0644\u06E1\u0643\u064E \u0645\u0650\u0646\u06E1')).toBe(
      '\u062A\u0650\u0644\u0652\u0643\u064E \u0645\u0650\u0646\u0652',
    );
  });

  it('leaves every other mark alone', () => {
    const marks = '\u0627\u0644\u0644\u0651\u0670\u0647\u0650 \u062D\u064E\u0633\u0628\u064F\u0647\u0657 \u0615';
    expect(indoPakForAlQalam(marks)).toBe(marks);
  });
});

describe('standardArabicLetters', () => {
  it('turns stored positional forms into the letters Nastaliq can draw', () => {
    // As QuranEnc's Junagarhi Urdu stores them: والا with U+FEFB, حفاظت with U+FEC7.
    expect(standardArabicLetters('وا\uFEFB')).toBe('والا');
    expect(standardArabicLetters('حفا\uFEC7ت')).toBe('حفاظت');
    expect(standardArabicLetters('\uFE82')).toBe('\u0622');
  });

  it('leaves honorifics, spacing harakat and ordinary text alone', () => {
    expect(standardArabicLetters('Muhammad ﷺ')).toBe('Muhammad ﷺ');
    expect(standardArabicLetters('\uFE70')).toBe('\uFE70');
    expect(standardArabicLetters('اللہ تعالیٰ ہی معبود برحق ہے')).toBe('اللہ تعالیٰ ہی معبود برحق ہے');
  });

  it('is idempotent and runs inside every translation clean-up', () => {
    const once = standardArabicLetters('وا\uFEFB حفا\uFEC7ت');
    expect(standardArabicLetters(once)).toBe(once);
    expect(cleanQuranEncTranslation('وا\uFEFB[1]')).toBe('والا');
    expect(hasPresentationLetters(cleanQuranEncTranslation('حفا\uFEC7ت'))).toBe(false);
    expect(hasPresentationLetters('وا\uFEFB')).toBe(true);
  });
});
