/**
 * Daily Ayah (lib/dailyAyah.ts + assets/content/daily-ayahs.json): one verse
 * per local calendar day, the same on Home and the widget, offline.
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  ayahDeepLink,
  ayahReaderPath,
  ayahReference,
  dailyAyahs,
  dayNumber,
  nextLocalMidnight,
  pickForDate,
  todaysAyah,
} from '../lib/dailyAyah';
import type { DailyAyahFile } from '../lib/dailyAyah';
import { tokenizeIndoPak } from '../lib/indoPak';
import { ayahQuote, splitWordSet } from '../lib/mushafService';

// Ayahs per surah (Hafs, 6236 in all).
const AYAH_COUNTS = [7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,59,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,52,52,44,28,28,20,56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,11,8,3,9,5,4,7,3,6,3,5,4,5,6];

const ROOT = path.join(__dirname, '..');
const file: DailyAyahFile = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'assets/content/daily-ayahs.json'), 'utf8'),
);

describe('pickForDate', () => {
  const list = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

  it('is the same all day, from 00:00 to 23:59', () => {
    const at = (h: number, m: number) => new Date(2027, 2, 14, h, m, 0);
    const morning = pickForDate(at(0, 0), list);
    expect(pickForDate(at(12, 0), list)).toBe(morning);
    expect(pickForDate(at(23, 59), list)).toBe(morning);
  });

  it('turns over at local midnight', () => {
    const before = new Date(2027, 2, 14, 23, 59, 59);
    const after = new Date(2027, 2, 15, 0, 0, 0);
    expect(dayNumber(after) - dayNumber(before)).toBe(1);
    expect(pickForDate(after, list)).not.toBe(pickForDate(before, list));
  });

  it('is deterministic and rotates through every entry', () => {
    const seen = new Set<string>();
    for (let i = 0; i < list.length; i++) {
      const d = new Date(2027, 0, 1 + i, 9);
      expect(pickForDate(d, list)).toBe(pickForDate(new Date(d), list));
      seen.add(pickForDate(d, list)!);
    }
    expect(seen.size).toBe(list.length);
  });

  it('stays in range for far-past and far-future dates', () => {
    for (const d of [new Date(1960, 5, 1), new Date(1970, 0, 1), new Date(2199, 11, 31)]) {
      expect(list).toContain(pickForDate(d, list));
    }
  });

  it('counts whole days across a DST change', () => {
    // Whatever the test machine's zone, a calendar week is 7 day numbers.
    expect(dayNumber(new Date(2027, 2, 31, 12)) - dayNumber(new Date(2027, 2, 24, 12))).toBe(7);
    expect(dayNumber(new Date(2027, 9, 31, 12)) - dayNumber(new Date(2027, 9, 24, 12))).toBe(7);
  });

  it('returns null for an empty list', () => {
    expect(pickForDate(new Date(), [])).toBeNull();
  });
});

describe('the bundled list', () => {
  it('has 60–100 verses, as the spec asks', () => {
    expect(file.ayahs.length).toBeGreaterThanOrEqual(60);
    expect(file.ayahs.length).toBeLessThanOrEqual(100);
    expect(dailyAyahs()).toHaveLength(file.ayahs.length);
  });

  it('every verse has Arabic, English, Urdu and a real reference', () => {
    for (const a of file.ayahs) {
      const where = `${a.surah}:${a.ayah}`;
      expect([where, a.surah >= 1 && a.surah <= 114]).toEqual([where, true]);
      expect([where, a.ayah >= 1 && a.ayah <= AYAH_COUNTS[a.surah - 1]]).toEqual([where, true]);
      expect([where, /[\u0621-\u064A]/.test(a.arabic)]).toEqual([where, true]);
      expect([where, /[A-Za-z]/.test(a.en)]).toEqual([where, true]);
      expect([where, /[\u0600-\u06FF]/.test(a.ur)]).toEqual([where, true]);
      expect([where, a.surahName.length > 0]).toEqual([where, true]);
    }
  });

  it('carries no markup, footnote markers or doubled spaces', () => {
    for (const a of file.ayahs) {
      for (const t of [a.arabic, a.en, a.ur]) {
        expect([`${a.surah}:${a.ayah}`, /[<>]|\[\d+\]|\s{2}|^\s|\s$/.test(t)])
          .toEqual([`${a.surah}:${a.ayah}`, false]);
      }
    }
  });

  it('has no duplicates', () => {
    const keys = file.ayahs.map(a => `${a.surah}:${a.ayah}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('matches tools/daily-ayah-refs.txt line for line (rebuild after editing it)', () => {
    const refs = fs.readFileSync(path.join(ROOT, 'tools/daily-ayah-refs.txt'), 'utf8')
      .split('\n').map(l => l.replace(/#.*/, '').trim()).filter(Boolean);
    expect(file.ayahs.map(a => `${a.surah}:${a.ayah}`)).toEqual(refs);
  });

  it('names its sources and has a review field (filled in before release)', () => {
    expect(file.source.arabic).toMatch(/bundled Indo-Pak Mushaf.*quran\.com text_indopak/);
    expect(file.source.english).toMatch(/english_saheeh/);
    expect(file.source.urdu).toMatch(/urdu_junagarhi/);
    expect(file.review).toHaveProperty('by');
    expect(file.review).toHaveProperty('at');
  });

  it('the Arabic is the bundled Mushaf\'s ayah, as a quote (signs kept, no rukūʿ or hizb mark)', () => {
    for (const a of file.ayahs) {
      expect([`${a.surah}:${a.ayah}`, a.arabic]).toEqual([`${a.surah}:${a.ayah}`, ayahQuote(a.surah, a.ayah)]);
      expect(a.arabic).not.toMatch(/[\uE022\u06DE]/);
    }
    expect(file.ayahs.find((a) => a.surah === 94 && a.ayah === 5)!.arabic).toMatch(/ \u06D9$/); // ۙ, as printed
  });

  it('carries each word\'s width for the widget, one per word, in em', () => {
    for (const a of file.ayahs) {
      const words = tokenizeIndoPak(a.arabic, splitWordSet()).filter((t) => t.kind === 'word');
      expect([`${a.surah}:${a.ayah}`, a.widths.length]).toEqual([`${a.surah}:${a.ayah}`, words.length]);
      for (const w of a.widths) expect(w > 0.1 && w < 6).toBe(true);
    }
  });

  it('kept the owner\'s approval through the change of script, and says so', () => {
    expect(file.review.by).toBeTruthy();
    expect(file.review.note).toMatch(/text_uthmani.*Indo-Pak.*same letters, verses and translations/);
  });

  it('todaysAyah picks from the bundled list', () => {
    const d = new Date(2027, 6, 4, 15);
    expect(todaysAyah(d)).toEqual(pickForDate(d, file.ayahs));
  });
});

describe('links and labels', () => {
  const a = { surah: 2, ayah: 255, surahName: 'Al-Baqara' };

  it('opens the reader at the verse', () => {
    expect(ayahReaderPath(a)).toBe('/quran/2?startAyah=255');
    expect(ayahDeepLink(a)).toBe('sukoon:///quran/2?startAyah=255');
  });

  it('formats the reference', () => {
    expect(ayahReference(a)).toBe('Al-Baqara 2:255');
  });

  it('nextLocalMidnight is the start of the next local day', () => {
    const now = new Date(2027, 4, 9, 18, 30).getTime();
    expect(nextLocalMidnight(now)).toBe(new Date(2027, 4, 10, 0, 0).getTime());
    expect(nextLocalMidnight(new Date(2027, 4, 10, 0, 0).getTime()))
      .toBe(new Date(2027, 4, 11, 0, 0).getTime());
  });
});
