/**
 * Daily Ayah: one verse per calendar day, the same on the Home card and the
 * home-screen widget, and fully offline.
 *
 * The verses live in assets/content/daily-ayahs.json, built by
 * tools/build-daily-ayahs.ts from tools/daily-ayah-refs.txt. The text comes
 * verbatim from the reader's own sources (the Arabic from the bundled Indo-Pak
 * Mushaf), never typed by hand.
 *
 * The pick depends only on the device's local calendar day, so the verse is
 * the same from 00:00 to 23:59 and turns over at local midnight.
 */

export interface DailyAyah {
  surah: number;
  ayah: number;
  /** Reader's English surah name, e.g. "Al-Baqara". */
  surahName: string;
  arabic: string;
  /** Saheeh International. */
  en: string;
  /** Muhammad Junagarhi. */
  ur: string;
  /**
   * The advance of each word of `arabic` in AlQalamQuran, in em (its words as lib/indoPak
   * tokenizes them, a word written in pieces as one): the widget's line budget.
   */
  widths: number[];
}

export interface DailyAyahFile {
  source: { arabic: string; english: string; urdu: string; names: string };
  /** Scholar sign-off; null until reviewed. A release gate, not a runtime check. */
  review: { by: string | null; at: string | null; note?: string };
  ayahs: DailyAyah[];
}

const DAY_MS = 86_400_000;

/** Whole local calendar days since 1970-01-01 (time of day and DST don't matter). */
export function dayNumber(d: Date): number {
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
}

/** The entry for `d`'s local day: `list[dayNumber(d) % list.length]`. */
export function pickForDate<T>(d: Date, list: readonly T[]): T | null {
  if (!list.length) return null;
  const n = dayNumber(d) % list.length;
  return list[n < 0 ? n + list.length : n];
}

let cached: DailyAyah[] | null = null;

/** The bundled list (loaded once). */
export function dailyAyahs(): DailyAyah[] {
  if (!cached) {
    const file: DailyAyahFile = require('../assets/content/daily-ayahs.json');
    cached = Array.isArray(file?.ayahs) ? file.ayahs : [];
  }
  return cached;
}

/** Today's verse (or `now`'s), from the bundled list. */
export function todaysAyah(now: Date = new Date()): DailyAyah | null {
  return pickForDate(now, dailyAyahs());
}

/** "Al-Baqara 2:255". */
export function ayahReference(a: Pick<DailyAyah, 'surahName' | 'surah' | 'ayah'>): string {
  return `${a.surahName} ${a.surah}:${a.ayah}`;
}

/** Opens the reader at the verse: app/quran/[surah].tsx reads `startAyah`. */
export function ayahReaderPath(a: Pick<DailyAyah, 'surah' | 'ayah'>): string {
  return `/quran/${a.surah}?startAyah=${a.ayah}`;
}

/** Deep link for the widget (scheme "sukoon"). */
export function ayahDeepLink(a: Pick<DailyAyah, 'surah' | 'ayah'>): string {
  return `sukoon://${ayahReaderPath(a)}`;
}

/** Midnight that ends `now`'s local day (when the next verse starts). */
export function nextLocalMidnight(now: number): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}
