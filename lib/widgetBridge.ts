/**
 * widgetBridge — the one snapshot the home-screen widgets (Prayer Times and
 * Daily Ayah) and the next-prayer notification read.
 *
 *   prayer  the engine's own instants for today and the next few days, for
 *           the saved place. Everything a prayer glance shows is derived from
 *           it AT THE MOMENT IT IS DRAWN (`glanceAt`), so nothing stored goes
 *           stale between redraws: "next" is always the first salah after now.
 *           No prayer time is ever calculated here; `buildWidgetData` asks
 *           PrayerTimesService (the same engine, prefs, country and zone as
 *           Prayer Times). Null until the app has a location.
 *   ayah    today's verse from the bundled list (lib/dailyAyah), for the
 *           device's local day; `ayahAt` re-picks if the day has turned.
 *   locale  the app language when it was built ('en' | 'ur').
 *
 * Pure parts are tested in __tests__/widgetBridge.test.ts. Storage is
 * AsyncStorage, which the headless widget task reads without the app open.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { dailyAyahs, dayNumber, nextLocalMidnight, pickForDate } from './dailyAyah';
import type { DailyAyah } from './dailyAyah';
import type { LocaleCode } from './i18n';
import { PRAYER_ORDER, SALAH_KEYS } from './prayerEngine';
import type { PrayerKey } from './prayerEngine';
import { dayKeyIn, msUntilNextMidnightIn } from './prayerZone';

export const WIDGET_DATA_KEY = 'sukoon_widget_v1';
/** Days of times kept: enough to carry the glance through a week without the app. */
export const WIDGET_DAYS = 7;
/** Rebuilt from the engine when older than this, even if days remain (prefs or place may have moved). */
export const WIDGET_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export interface WidgetDay {
  /** `YYYY-MM-DD`, the civil day in the location's zone. */
  dateKey: string;
  /** The engine's instants (epoch ms) for that day. */
  ts: Record<PrayerKey, number>;
}

export interface PrayerSnapshot {
  /** Place name as saved ('' when the app has coordinates only). */
  place: string;
  /** IANA zone of the location ('' = the device's zone). */
  tz: string;
  /** Today and the following days, in order. */
  days: WidgetDay[];
}

export interface WidgetData {
  v: 2;
  locale: LocaleCode;
  updatedAt: number;
  prayer: PrayerSnapshot | null;
  ayah: DailyAyah | null;
  /** `dayNumber` of the local day `ayah` was picked for. */
  ayahDay: number;
}

/** What a prayer glance shows at one instant. */
export interface Glance {
  nextKey: PrayerKey;
  nextAt: number;
  /**
   * The salah before it (epoch ms), for "how far along": the last one at or
   * before now in the snapshot, or the day before's Isha (a day earlier than
   * the first day's, near enough) when now is before the snapshot's first Fajr.
   */
  prevAt: number;
  /** The five salah (and sunrise) of the day the next prayer falls on. */
  dayTimes: Record<PrayerKey, number>;
  /** True when that day is not today in the location's zone (after Isha: tomorrow's Fajr). */
  isTomorrow: boolean;
  tz: string;
  place: string;
}

/** Shape of PrayerTimesService.getUpcomingDays entries that matter here. */
export interface EngineDay {
  dateKey: string;
  times: { ts: Record<PrayerKey, number> };
}

function validTs(ts: unknown): ts is Record<PrayerKey, number> {
  if (!ts || typeof ts !== 'object') return false;
  return PRAYER_ORDER.every((k) => Number.isFinite((ts as Record<string, unknown>)[k]));
}

/** Prayer snapshot from engine days; days with a missing or broken instant are dropped. Null if none survive. */
export function prayerSnapshotFrom(days: EngineDay[], place: string, tz: string | null | undefined): PrayerSnapshot | null {
  const out: WidgetDay[] = [];
  for (const d of days) {
    if (!d || typeof d.dateKey !== 'string' || !validTs(d.times?.ts)) continue;
    const ts = {} as Record<PrayerKey, number>;
    for (const k of PRAYER_ORDER) ts[k] = d.times.ts[k];
    out.push({ dateKey: d.dateKey, ts });
  }
  return out.length ? { place: place ?? '', tz: tz ?? '', days: out } : null;
}

/** The full snapshot at `now`: the prayer part (or null) plus today's verse. */
export function widgetDataFrom(
  prayer: PrayerSnapshot | null,
  now: number,
  locale: LocaleCode,
  list: readonly DailyAyah[] = dailyAyahs(),
): WidgetData {
  const today = new Date(now);
  return { v: 2, locale, updatedAt: now, prayer, ayah: pickForDate(today, list), ayahDay: dayNumber(today) };
}

function parsePrayer(o: any): PrayerSnapshot | null {
  if (!o || !Array.isArray(o.days)) return null;
  const days: WidgetDay[] = o.days.filter((d: any) => d && typeof d.dateKey === 'string' && validTs(d.ts));
  if (!days.length) return null;
  return { place: typeof o.place === 'string' ? o.place : '', tz: typeof o.tz === 'string' ? o.tz : '', days };
}

function parseAyah(o: any): DailyAyah | null {
  if (!o || !Number.isInteger(o.surah) || !Number.isInteger(o.ayah)) return null;
  for (const k of ['surahName', 'arabic', 'en', 'ur']) if (typeof o[k] !== 'string') return null;
  const widths = Array.isArray(o.widths) && o.widths.every(Number.isFinite) ? o.widths : [];
  return { surah: o.surah, ayah: o.ayah, surahName: o.surahName, arabic: o.arabic, en: o.en, ur: o.ur, widths };
}

/**
 * Stored JSON back to data; anything unexpected is null (the caller rebuilds).
 * A v1 snapshot (prayer only) is read as v2 with no verse, which is rebuilt.
 */
export function parseWidgetData(raw: string | null): WidgetData | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw);
    if (!o || !Number.isFinite(o.updatedAt)) return null;
    if (o.v === 1) {
      if (!Array.isArray(o.days)) return null;
      return { v: 2, locale: 'en', updatedAt: o.updatedAt, prayer: parsePrayer(o), ayah: null, ayahDay: -1 };
    }
    if (o.v !== 2) return null;
    return {
      v: 2,
      locale: o.locale === 'ur' ? 'ur' : 'en',
      updatedAt: o.updatedAt,
      prayer: parsePrayer(o.prayer),
      ayah: parseAyah(o.ayah),
      ayahDay: Number.isInteger(o.ayahDay) ? o.ayahDay : -1,
    };
  } catch {
    return null;
  }
}

/**
 * The prayer glance at `now`: the first salah instant after now (sunrise is not
 * a prayer), and the day it falls on. After Isha that is tomorrow's Fajr, with
 * tomorrow's five times. Null with no prayer part or none left after now.
 */
export function glanceAt(p: PrayerSnapshot | null | undefined, now: number): Glance | null {
  if (!p) return null;
  let prevAt = p.days.length ? p.days[0].ts.isha - 24 * 60 * 60 * 1000 : now;
  for (const day of p.days) {
    for (const key of SALAH_KEYS) {
      const at = day.ts[key];
      if (at > now) {
        return {
          nextKey: key,
          nextAt: at,
          prevAt,
          dayTimes: day.ts,
          isTomorrow: day.dateKey !== dayKeyIn(p.tz || null, now),
          tz: p.tz,
          place: p.place,
        };
      }
      prevAt = at;
    }
  }
  return null;
}

/** The verse for `now`'s local day: the stored one if it is still that day, else a fresh pick. */
export function ayahAt(d: WidgetData | null, now: number, list: readonly DailyAyah[] = dailyAyahs()): DailyAyah | null {
  const today = new Date(now);
  if (d?.ayah && d.ayahDay === dayNumber(today)) {
    // The snapshot says which verse is today's; its words come from the bundled list, so a
    // snapshot written by an older version (the Uthmani text, no widths) shows the current text.
    const { surah, ayah } = d.ayah;
    return list.find((a) => a.surah === surah && a.ayah === ayah) ?? d.ayah;
  }
  return pickForDate(today, list);
}

/**
 * Rebuild when there is no snapshot, it is old or from the future, the language
 * or the local day has changed, there is no prayer part yet (a location may
 * have been set since), or the prayers are about to run out.
 */
export function needsRebuild(d: WidgetData | null, now: number, locale: LocaleCode): boolean {
  if (!d) return true;
  if (now - d.updatedAt > WIDGET_MAX_AGE_MS || d.updatedAt > now + 60_000) return true;
  if (d.locale !== locale || d.ayahDay !== dayNumber(new Date(now))) return true;
  if (!d.prayer) return true;
  // Fewer than two days of prayers left after now.
  const last = d.prayer.days[d.prayer.days.length - 1];
  return !(last.ts.isha > now + 24 * 60 * 60 * 1000);
}

/**
 * The instants at which what a widget shows changes, after `now`, in order:
 * every salah time, each midnight in the location's zone (when "Tomorrow"
 * becomes "Today"), and each midnight on the device (a new verse). The native
 * side wakes at the first of them; the countdown's 5-minute steps are its own
 * non-waking alarm.
 */
export function redrawTicks(d: WidgetData | null, now: number, max = 24): number[] {
  if (!d) return [];
  const ticks = new Set<number>();
  const p = d.prayer;
  if (p) {
    for (const day of p.days) for (const key of SALAH_KEYS) if (day.ts[key] > now) ticks.add(day.ts[key]);
    let t = now;
    for (let i = 0; i < p.days.length; i++) {
      t += msUntilNextMidnightIn(p.tz || null, t);
      ticks.add(t);
    }
  }
  let m = now;
  for (let i = 0; i < WIDGET_DAYS; i++) {
    m = nextLocalMidnight(m);
    ticks.add(m);
  }
  return [...ticks].sort((a, b) => a - b).slice(0, max);
}

// ── storage ───────────────────────────────────────────────────────────────

export async function readWidgetData(): Promise<WidgetData | null> {
  try {
    return parseWidgetData(await AsyncStorage.getItem(WIDGET_DATA_KEY));
  } catch {
    return null;
  }
}

/** Saves the snapshot (null clears it). */
export async function writeWidgetData(d: WidgetData | null): Promise<void> {
  try {
    if (d) await AsyncStorage.setItem(WIDGET_DATA_KEY, JSON.stringify(d));
    else await AsyncStorage.removeItem(WIDGET_DATA_KEY);
  } catch {}
}

/**
 * A fresh snapshot: the saved location through the one engine (prayer is null
 * when the app has no location yet: the Prayer widget then asks for one) and
 * today's verse, in the current app language. Never null: the Daily Ayah
 * widget needs no location.
 */
export async function buildWidgetData(now: number = Date.now()): Promise<WidgetData> {
  // Required lazily: the engine pulls in prefs and profiles, which the pure helpers above don't need.
  const { PrayerTimesService } = require('./prayerTimes') as typeof import('./prayerTimes');
  const { i18n } = require('./i18n') as typeof import('./i18n');
  let prayer: PrayerSnapshot | null = null;
  try {
    const loc = await PrayerTimesService.getSavedLocation();
    if (loc) {
      const days = await PrayerTimesService.getUpcomingDays(loc.lat, loc.lng, WIDGET_DAYS, new Date(now));
      prayer = prayerSnapshotFrom(days, loc.name, loc.tz);
    }
  } catch {
    prayer = null;
  }
  return widgetDataFrom(prayer, now, i18n.getLocale());
}

/** Fire-and-forget: rebuild the snapshot and redraw every widget (no-op off Android). */
export function requestWidgetRefresh(): void {
  try {
    (require('./glance') as typeof import('./glance')).requestGlanceRefresh();
  } catch {}
}
