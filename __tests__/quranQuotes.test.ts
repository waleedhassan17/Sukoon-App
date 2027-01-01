/**
 * Quotes of the Quran outside the reader (Daily Ayah, shares, emotion screens, bookmarks) are the
 * Mushaf's own text, found from words in any spelling: lib/mushafService mushafQuote.
 * The other spelling here is quran.com's Uthmani Al-Fatiha (fixtures/fatiha-uthmani.json).
 */
import * as fs from 'fs';
import * as path from 'path';
import { ayahNumberOfText, ayahQuote, ayahSkeleton, mushafQuote, surahAyahs, tokensText } from '../lib/mushafService';
import { verseArabic } from '../lib/emotionService';
import { withMushafText, type SavedVerse } from '../contexts/SavedVersesContext';
import { arabicLength } from '../lib/shareCard';
import { quranInline, quranTokens } from '../components/quran/QuranText';

const fatihaUthmani = require('./fixtures/fatiha-uthmani.json') as {
  verses: { verse_key: string; text_uthmani: string }[];
};
const uthmani = ['', ...fatihaUthmani.verses.map((v) => v.text_uthmani)];
const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const words = (s: string) => s.split(' ');

describe('mushafQuote', () => {
  it('finds every ayah of Al-Fatiha from its Uthmani spelling', () => {
    for (let n = 1; n <= 7; n++) {
      expect(ayahSkeleton(uthmani[n])).toBe(ayahSkeleton(ayahQuote(1, n)!));
      expect(mushafQuote(1, uthmani[n], n)).toBe(ayahQuote(1, n));
    }
  });

  it('finds a run of words, and gives the Mushaf\'s words for it, the stop sign printed after it too', () => {
    const whole = words(ayahQuote(1, 7)!); // … عَلَيۡهِمۡ, then the small circle and ۙ stacked, then غَيۡرِ …
    const sign = whole.findIndex((w) => !/[\u0621-\u064A]/.test(w));
    expect(whole[sign]).toBe('\uE021\u06D9');
    expect(sign).toBeGreaterThan(0);
    const run = words(uthmani[7]).slice(0, sign).join(' '); // to عليهم, in the Uthmani spelling
    expect(mushafQuote(1, run, 7)).toBe(whole.slice(0, sign + 1).join(' '));
  });

  it('is null for words not in the ayah, or in it twice', () => {
    expect(mushafQuote(1, uthmani[2], 3)).toBeNull();
    expect(mushafQuote(1, '', 1)).toBeNull();
    // The last words of 94:6 are 94:5's too: twice in 94:5-6.
    const tail = words(ayahQuote(94, 6)!).slice(1, -1).join(' ');
    expect(mushafQuote(94, tail, 6)).not.toBeNull();
    expect(mushafQuote(94, tail, 5, 6)).toBeNull();
  });

  it('quotes ayahs in a row with the number between, as the Mushaf numbers them', () => {
    const both = mushafQuote(94, `${ayahQuote(94, 5)} ${ayahQuote(94, 6)}`, 5, 6)!;
    expect(both).toBe(`${ayahQuote(94, 5)} \u0665 ${ayahQuote(94, 6)}`);
    expect(quranTokens(both).filter((t) => t.kind === 'ayah').map((t) => (t as { n: number }).n)).toEqual([5]);
  });

  it('leaves out the rukūʿ ع and the hizb ۞, and keeps a stop sign written with the ع', () => {
    const marks = (s: number, a: number) => tokensText(surahAyahs(s).find((x) => x.n === a)!.tokens);
    expect(marks(2, 152)).toContain('\uE022');
    expect(ayahQuote(2, 152)).not.toContain('\uE022');
    // Every ayah whose own text has a sign written together with the ع keeps that sign.
    let stacked = 0;
    for (let s = 1; s <= 114; s++) {
      for (const a of surahAyahs(s)) {
        for (const t of a.tokens) {
          if (t.kind !== 'sign' || !t.text.includes('\uE022') || t.text === '\uE022') continue;
          stacked++;
          const kept = t.text.replace(/\uE022/g, '');
          expect([`${s}:${a.n}`, ayahQuote(s, a.n)!.endsWith(` ${kept}`)]).toEqual([`${s}:${a.n}`, true]);
        }
        if (a.tokens.some((t) => t.kind === 'sign' && t.text === '\u06DE')) {
          expect(ayahQuote(s, a.n)).not.toContain('\u06DE');
        }
      }
    }
    expect(stacked).toBe(11); // with 4:33 and 56:38 (tools/fix-mushaf-lines.ts RUKU_ADDED), not 56:40
  });
});

describe('ayahSkeleton', () => {
  it('reads ٮ as ي, unless a hamza is written on it (its hamza seat, like ئ)', () => {
    // 2:286 مَوۡلٰٮنَا and the Uthmani مَوْلَىٰنَا; the seat of 13:28 تَطۡمَٮِٕنُّ and تَطْمَئِنُّ.
    expect(ayahSkeleton('\u0645\u0648\u0644\u0670\u066E\u0646\u0627')).toBe(ayahSkeleton('\u0645\u0648\u0644\u0649\u0670\u0646\u0627'));
    expect(ayahSkeleton('\u062A\u0637\u0645\u066E\u0650\u0655\u0646')).toBe(ayahSkeleton('\u062A\u0637\u0645\u0626\u0650\u0646'));
  });

  it('reads the Urdu letter forms as the Arabic ones', () => {
    expect(ayahSkeleton('\u06A9\u06CC\u06C1')).toBe(ayahSkeleton('\u0643\u064A\u0647'));
  });
});

describe('verses from the guidance API', () => {
  it('take the Mushaf\'s text of the words sent, of a range too', () => {
    expect(verseArabic(1, 2, undefined, uthmani[2])).toBe(ayahQuote(1, 2));
    expect(verseArabic(1, 6, '6-7', `${uthmani[6]} ${uthmani[7]}`)).toBe(`${ayahQuote(1, 6)} \u0666 ${ayahQuote(1, 7)}`);
  });

  it('the whole ayah when none were sent; what was sent when the Mushaf has no such words there', () => {
    expect(verseArabic(1, 4, undefined, '')).toBe(ayahQuote(1, 4));
    expect(verseArabic(1, 4, undefined, uthmani[2])).toBe(uthmani[2]);
    expect(verseArabic(999, 1, undefined, 'x')).toBe('x');
  });
});

describe('quotes in the Uthmani spelling', () => {
  // Ayahs whose Uthmani spelling differs from the Indo-Pak in more than marks: a silent ي (أَفَإِي۟ن),
  // a small noon for a noon (نُـۨجِى), hamza seats (امۡرِىٴٍ for ٱمۡرِئٍ). quran.com's own text.
  const spellings = require('./fixtures/uthmani-spellings.json') as { verses: Record<string, string> };

  it('find the Mushaf\'s text of the ayah', () => {
    const wrong = Object.entries(spellings.verses).filter(([key, text]) => {
      const [s, a] = key.split(':').map(Number);
      return mushafQuote(s, text, a) !== ayahQuote(s, a) || ayahNumberOfText(s, text) !== a;
    });
    expect(wrong.map(([k]) => k)).toEqual([]);
    expect(Object.keys(spellings.verses)).toHaveLength(19);
  });
});

describe('bookmarks saved in another spelling', () => {
  const saved = (ayah: number, arabic: string): SavedVerse => ({ surah: 1, ayah, arabic, english: '', savedAt: 1 });

  it('take the Mushaf\'s text; others keep theirs, and an unchanged list is the same list', () => {
    const out = withMushafText([saved(2, uthmani[2]), saved(3, 'not a verse'), saved(4, ayahQuote(1, 4)!)]);
    expect(out.map((v) => v.arabic)).toEqual([ayahQuote(1, 2), 'not a verse', ayahQuote(1, 4)]);
    expect(withMushafText(out)).toBe(out);
  });

  it('run once, after the first screen has settled', () => {
    const src = read('contexts/SavedVersesContext.tsx');
    expect(src).toMatch(/InteractionManager\.runAfterInteractions\(\(\) => \{\s*const quoted = withMushafText\(latest\.current\)/);
    expect(src).toMatch(/if \(text === TEXT_VERSION\) return;/);
  });

  it('run again on bookmarks restored from the cloud', () => {
    const src = read('lib/dataSyncService.ts');
    expect(src).toMatch(/setItem\('sukoon_saved_verses', JSON\.stringify\(cloudVerses\.verses\)\);[\s\S]{0,300}removeItem\('sukoon_saved_verses_text'\)/);
    expect(read('contexts/SavedVersesContext.tsx')).toContain("const TEXT_KEY = 'sukoon_saved_verses_text';");
  });
});

describe('the share card', () => {
  it('draws an Ayah through quranInline, its signs in boxes, two spaces between words', () => {
    const src = read('components/share/ShareCard.tsx');
    expect(src).toMatch(/content\.kind === 'ayah'[\s\S]*?quranInline\(quranTokens\(content\.arabic\), \{[\s\S]*?space: 2,/);
    const kids = quranInline(quranTokens(ayahQuote(94, 5)!), { fontSize: 20, color: '#000', markerColor: '#000', space: 2 });
    expect(typeof kids[0]).toBe('string');
    expect(kids[0] as string).toMatch(/^\S+ {2}\S+ {2}\S+ {2}\S+\u00A0$/); // four words, glued to the ۙ box
    expect(kids).toHaveLength(3);
    expect(kids[2]).toBe('\u2060'); // the box is not the Text's last character
  });

  it('sizes the Arabic by its letters, not the Indo-Pak text\'s own signs', () => {
    expect(arabicLength('\u0628\u0628 \uE022')).toBe(arabicLength('\u0628\u0628'));
  });
});
