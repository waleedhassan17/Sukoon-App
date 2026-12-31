/**
 * The shared Quran text clean-up (lib/quranText.ts): one copy for the reader,
 * the bundled daily-ayah list and the widget, so a verse reads the same
 * everywhere.
 */

import {
  cleanQuranEncTranslation,
  cleanUthmaniText,
  hasPresentationLetters,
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
