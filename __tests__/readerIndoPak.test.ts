/**
 * The Surah reader shows the Indo-Pak text of the bundled Mushaf (the text the Mushaf pages
 * show), counts Al-Fatiha with its Bismillah as ayah 1, and draws stop signs and ayah numbers
 * as boxes inside the text so Android never puts a sign on the next word.
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ayahNumberOfText,
  bismillahTokens,
  indoPakAyahTexts,
  splitWordSet,
  surahAyahs,
  tokensText,
} from '../lib/mushafService';
import { tokenizeIndoPak, type QuranToken } from '../lib/indoPak';
import { prepareSurahData, QuranService, type SurahData } from '../lib/quranService';
import { withFatihaNumbers, type SavedVerse } from '../contexts/SavedVersesContext';
import { quranInline, quranTokens } from '../components/quran/QuranText';

const fixture = require('./fixtures/quran-indopak.json') as { verses: Record<string, string> };
const fatihaUthmani = require('./fixtures/fatiha-uthmani.json') as {
  verses: { verse_key: string; text_uthmani: string }[];
};
const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

/**
 * The letters, marks and signs of some tokens in order, without spaces: one layout writes a split
 * word as one token (وَ يُقِيۡمُوۡنَ), another breaks its line inside it.
 */
const flat = (tokens: QuranToken[]) =>
  tokens.filter((t) => t.kind !== 'ayah').map((t) => t.text).join('').replace(/ /g, '');

describe('ayahs read off the Mushaf pages', () => {
  const counts = Array.from({ length: 114 }, (_, i) => surahAyahs(i + 1).length);

  it('gives all 6,236 ayahs, numbered 1…n in every surah', () => {
    expect(counts.reduce((a, b) => a + b, 0)).toBe(6236);
    for (let s = 1; s <= 114; s++) {
      expect(surahAyahs(s).map((a) => a.n)).toEqual(Array.from({ length: counts[s - 1] }, (_, i) => i + 1));
    }
    expect([counts[0], counts[1], counts[8], counts[25], counts[107], counts[113]]).toEqual([7, 286, 129, 227, 3, 6]);
  });

  it('reads the same ayahs from the 15-line pages', () => {
    for (let s = 1; s <= 114; s++) {
      const a15 = surahAyahs(s, 15).map((a) => flat(a.tokens));
      const a16 = surahAyahs(s, 16).map((a) => flat(a.tokens));
      expect(a15).toEqual(a16);
    }
  });

  it('matches quran.com text_indopak for sample ayahs', () => {
    for (const [key, text] of Object.entries(fixture.verses)) {
      const [s, a] = key.split(':').map(Number);
      const ours = surahAyahs(s).find((x) => x.n === a)!;
      expect(flat(ours.tokens)).toBe(flat(tokenizeIndoPak(text)));
    }
  });

  it("counts Al-Fatiha's Bismillah as its first ayah", () => {
    expect(flat(surahAyahs(1)[0].tokens)).toBe(flat(bismillahTokens()));
    // Other surahs open with their own first ayah, not the Bismillah heading.
    expect(surahAyahs(2)[0].tokens.some((t) => t.kind === 'word' && t.text.startsWith('\u0628\u0650\u0633'))).toBe(false);
  });

  it('keeps each ayah-end sign with its ayah and the hizb sign with the next', () => {
    const t = surahAyahs(1)[6].tokens;
    expect(t[t.length - 1]).toEqual({ kind: 'sign', text: '\uE022' }); // rukūʿ after 1:7
    const opens = surahAyahs(2).filter((a) => a.tokens[0]?.text === '\u06DE').map((a) => a.n);
    expect(opens.length).toBeGreaterThan(0);
  });

  it('writes an ayah as one string that tokenizes back to the same words and signs', () => {
    for (const s of [1, 2, 9, 36, 112]) {
      for (const a of surahAyahs(s)) expect(flat(tokenizeIndoPak(tokensText(a.tokens)))).toBe(flat(a.tokens));
    }
    expect(indoPakAyahTexts(112).length).toBe(5);
  });

  it('tokenizes every ayah back to the same tokens, words in pieces kept whole', () => {
    // A quote, the Daily Ayah and the widget keep an ayah as tokensText (jazm as U+0652) and
    // tokenize it again; the split-word list is in the source's spelling (U+06E1).
    const wrong: string[] = [];
    for (let s = 1; s <= 114; s++) {
      for (const a of surahAyahs(s)) {
        const again = tokenizeIndoPak(tokensText(a.tokens), splitWordSet());
        if (JSON.stringify(again) !== JSON.stringify(a.tokens)) wrong.push(`${s}:${a.n}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('keeps a sign written after a word with its own marks (12:108 قف with ؔ over it)', () => {
    const a = surahAyahs(12).find((x) => x.n === 108)!;
    const i = a.tokens.findIndex((t) => t.kind === 'sign' && t.text.includes('\uE01E'));
    expect(a.tokens[i].text).toBe('\uE01E\u0614');
    expect(a.tokens[i - 1].text).not.toContain('\u0614');
  });
});

describe('ayahNumberOfText (bookmarks saved in any spelling)', () => {
  it('finds each Al-Fatiha ayah from its Uthmani text', () => {
    fatihaUthmani.verses.forEach((v, i) => expect(ayahNumberOfText(1, v.text_uthmani)).toBe(i + 1));
  });

  it('finds an ayah from its Indo-Pak text and gives null for text that is no ayah', () => {
    expect(ayahNumberOfText(2, fixture.verses['2:255'])).toBe(255);
    expect(ayahNumberOfText(1, 'hello')).toBeNull();
    expect(ayahNumberOfText(1, '')).toBeNull();
  });
});

const uthmani = fatihaUthmani.verses.map((v) => v.text_uthmani);
const ayah = (n: number, text: string, extra: object = {}) => ({
  number: n, numberInSurah: n, text, translation: `en ${n}`, urduTranslation: `ur ${n}`,
  audio: `a${n}.mp3`, juz: 1, page: 1, hizbQuarter: 1, ...extra,
});
const meta = (n: number, count: number) => ({
  number: n, name: '', englishName: `S${n}`, englishNameTranslation: '', numberOfAyahs: count, revelationType: 'Meccan',
});

describe('prepareSurahData', () => {
  it('puts the Indo-Pak text in place of the downloaded Arabic, keeping translations and audio', () => {
    const data: SurahData = {
      meta: meta(112, 4),
      ayahs: [1, 2, 3, 4].map((n) => ayah(n, `uthmani ${n}`)),
      bismillahText: 'bismillah',
    };
    const out = prepareSurahData(112, data);
    expect(out.ayahs.map((a) => a.text)).toEqual(indoPakAyahTexts(112).slice(1));
    expect(out.ayahs.map((a) => a.translation)).toEqual(['en 1', 'en 2', 'en 3', 'en 4']);
    expect(out.ayahs.map((a) => a.audio)).toEqual(['a1.mp3', 'a2.mp3', 'a3.mp3', 'a4.mp3']);
    expect(prepareSurahData(112, out)).toBe(out);
  });

  it('keeps the downloaded Arabic when its ayahs do not line up with the Mushaf', () => {
    const data: SurahData = { meta: meta(112, 1), ayahs: [ayah(1, 'only one')], bismillahText: 'b' };
    expect(prepareSurahData(112, data).ayahs[0].text).toBe('only one');
  });

  it("gives Al-Fatiha cached without its Bismillah the Bismillah back as ayah 1", () => {
    const old: SurahData = {
      meta: meta(1, 7),
      ayahs: uthmani.slice(1).map((t, i) => ayah(i + 1, t, { audio: `a${i + 2}.mp3`, translation: `en ${i + 2}` })),
      bismillahText: uthmani[0],
      bismillahAudio: 'a1.mp3',
    };
    const out = prepareSurahData(1, old);
    expect(out.ayahs.map((a) => a.numberInSurah)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(out.ayahs.map((a) => a.text)).toEqual(indoPakAyahTexts(1).slice(1));
    expect(out.ayahs.map((a) => a.audio)).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => `a${n}.mp3`));
    expect(out.ayahs[0].translation).toBe('In the name of Allah, the Most Gracious, the Most Merciful');
    expect(out.ayahs.slice(1).map((a) => a.translation)).toEqual([2, 3, 4, 5, 6, 7].map((n) => `en ${n}`));
    expect(out.bismillahText).toBeUndefined();
    expect(out.bismillahAudio).toBeUndefined();
    expect(prepareSurahData(1, out)).toBe(out);
  });

  it("drops the Bismillah heading for Al-Fatiha and At-Tawbah and keeps one for the rest", () => {
    const fatiha: SurahData = { meta: meta(1, 7), ayahs: uthmani.map((t, i) => ayah(i + 1, t)), bismillahText: 'b', bismillahAudio: 'a1.mp3' };
    const f = prepareSurahData(1, fatiha);
    expect(f.ayahs).toHaveLength(7);
    expect(f.bismillahText).toBeUndefined();
    expect(f.bismillahAudio).toBeUndefined();
    expect(prepareSurahData(9, { meta: meta(9, 1), ayahs: [ayah(1, 'x')] }).bismillahText).toBeUndefined();
    expect(prepareSurahData(2, { meta: meta(2, 1), ayahs: [ayah(1, 'x')] }).bismillahText).toBeTruthy();
  });
});

describe('getSurah', () => {
  const QURANCOM = 'https://api.quran.com/api/v4/quran/verses/uthmani?chapter_number=1';
  const json = (body: unknown) => Promise.resolve({ ok: true, status: 200, statusText: 'OK', json: () => Promise.resolve(body) });

  beforeEach(async () => {
    await AsyncStorage.clear();
    global.fetch = jest.fn((url: string) => {
      if (url === QURANCOM) return json({ verses: fatihaUthmani.verses });
      if (url.includes('quranenc.com') && url.includes('/1')) {
        return json({ result: uthmani.map((_, i) => ({ sura: '1', aya: String(i + 1), translation: `${url.includes('urdu') ? 'ur' : 'en'} ${i + 1}` })) });
      }
      if (url.includes('alquran.cloud') && url.includes('/surah/1/ar.alafasy')) {
        return json({
          code: 200,
          data: { number: 1, name: 'الفاتحة', englishName: 'Al-Faatiha', englishNameTranslation: 'The Opening', numberOfAyahs: 7, revelationType: 'Meccan',
            ayahs: uthmani.map((t, i) => ({ numberInSurah: i + 1, text: t, audio: `a${i + 1}.mp3` })) },
        });
      }
      return Promise.reject(new Error(`unexpected ${url}`));
    }) as any;
  });

  // The download's request timeouts must not keep the test run alive.
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("downloads Al-Fatiha again when the cached copy lacks its Bismillah, and counts it as ayah 1", async () => {
    await AsyncStorage.setItem('@quran_surah_1', JSON.stringify({
      timestamp: Date.now(),
      data: { meta: meta(1, 7), ayahs: uthmani.slice(1).map((t, i) => ayah(i + 1, t)), bismillahText: uthmani[0], bismillahAudio: 'a1.mp3' },
    }));
    const surah = await QuranService.getSurah(1);
    expect(global.fetch).toHaveBeenCalledWith(QURANCOM, expect.anything());
    expect(surah.ayahs.map((a) => a.numberInSurah)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(surah.ayahs.map((a) => a.translation)).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => `en ${n}`));
    expect(surah.ayahs.map((a) => a.audio)).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => `a${n}.mp3`));
    expect(surah.ayahs.map((a) => a.text)).toEqual(indoPakAyahTexts(1).slice(1));
    expect(surah.bismillahAudio).toBeUndefined();
  });
});

describe('Al-Fatiha bookmarks saved under the old numbering', () => {
  const saved = (ayahN: number, arabic: string, savedAt = 1): SavedVerse => ({ surah: 1, ayah: ayahN, arabic, english: '', savedAt });

  it('take the number of the ayah their Arabic is', () => {
    const old = [saved(1, uthmani[1]), saved(6, uthmani[6]), { ...saved(3, 'x'), surah: 2 }];
    const out = withFatihaNumbers(old);
    expect(out.map((v) => `${v.surah}:${v.ayah}`)).toEqual(['1:2', '1:7', '2:3']);
    expect(withFatihaNumbers(out)).toBe(out);
  });

  it('keep one bookmark when the same ayah was saved under both numbers', () => {
    const out = withFatihaNumbers([saved(2, indoPakAyahTexts(1)[2], 9), saved(1, uthmani[1], 1)]);
    expect(out).toHaveLength(1);
    expect(out[0].savedAt).toBe(9);
  });

  it('leave a bookmark whose Arabic matches no ayah as it is', () => {
    const list = [saved(4, '')];
    expect(withFatihaNumbers(list)).toBe(list);
  });
});

describe('quranInline (signs and ayah numbers as boxes in the text)', () => {
  const tokens = tokenizeIndoPak(indoPakAyahTexts(1)[7]);
  const out = quranInline(tokens, { fontSize: 24, color: '#000', markerColor: '#080', ayah: 7 });
  const boxes = out.filter((c) => React.isValidElement(c));

  it('draws each sign and the ayah number as a box, the ayah-end sign above the number', () => {
    // 1:7 has ۙ mid-ayah and ends with the rukūʿ sign, which goes above the ornament.
    expect(boxes).toHaveLength(2);
    expect(out.filter((c) => typeof c === 'string').join('')).not.toMatch(/[\u0615\u06D6-\u06DB\uE022]/);
  });

  it('joins every box to the word before it, so a sign never starts a line', () => {
    out.forEach((c, i) => {
      if (React.isValidElement(c)) expect(String(out[i - 1])).toMatch(/\u00A0$/);
    });
  });

  it('never ends with a box (React Native would place it as if the line were right-aligned)', () => {
    // Ends with the ayah number, with a stop sign, and with a word.
    const endings = [
      out,
      quranInline(tokenizeIndoPak(indoPakAyahTexts(1)[7]), { fontSize: 24, color: '#000', markerColor: '#080' }),
      quranInline(tokenizeIndoPak(indoPakAyahTexts(1)[1]), { fontSize: 24, color: '#000', markerColor: '#080' }),
    ];
    expect(endings[1].some((c) => React.isValidElement(c))).toBe(true);
    for (const kids of endings) {
      const last = kids[kids.length - 1];
      expect(React.isValidElement(last)).toBe(false);
      expect(typeof last).toBe('string');
    }
    expect(endings[0][endings[0].length - 1]).toBe('\u2060');
  });
});

describe('reader screens', () => {
  const reader = read('app/quran/[surah].tsx');

  it('draws the Arabic through the Indo-Pak boxes, not as plain text with ar-SA digits', () => {
    expect(reader).not.toMatch(/toLocaleString\('ar-SA'\)/);
    expect(reader).toContain('<QuranText');
    expect(reader).toContain('quranInline(quranTokens(ay.text)');
    expect(read('app/(tabs)/saved.tsx')).toContain('<QuranText');
  });

  it("shows the Bismillah heading from the Mushaf text, and none above Al-Fatiha", () => {
    expect(reader).toContain('tokensText(bismillahTokens())');
    expect(reader.match(/surahNumber !== 1 && surahNumber !== 9 && <SurahIntro/g)).toHaveLength(2);
  });

  it('asks the fallback download for the same translators as the main one', () => {
    const service = read('lib/quranService.ts');
    expect(service).toContain('const QURANCOM_ENGLISH_ID = 20;');
    expect(service).toContain('const QURANCOM_URDU_ID = 54;');
    expect(service).not.toContain('translations=131,149');
  });
});

describe('words written in pieces, in flowing text', () => {
  it('are one word, and a line never breaks inside one', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { indoPakAyahTexts } = require('../lib/mushafService');
    const tokens = quranTokens(indoPakAyahTexts(93)[7]);
    const words = tokens.filter((t) => t.kind === 'word');
    expect(words).toHaveLength(3); // وَوَجَدَكَ ضَآلًّا فَهَدٰى
    expect(words[1].text).toContain(' ');
    const text = quranInline(tokens, { fontSize: 24, color: '#000', markerColor: '#080' })
      .filter((x) => typeof x === 'string')
      .join('');
    expect(text).toContain(words[1].text.replace(/ /g, ' \u2060'));
    // Between words a plain space (a line may break there), inside one the word joiner after it.
    expect(text.split(' ').length - 1).toBe(words.length - 1 + (words[1].text.split(' ').length - 1));
    expect((text.match(/ \u2060/g) || []).length).toBe(words[1].text.split(' ').length - 1);
  });
});
