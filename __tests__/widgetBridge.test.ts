/**
 * The widget snapshot (lib/widgetBridge): "what's next" at any instant, today's
 * verse, the snapshot's storage and freshness, and the redraw instants, against
 * hand-made days and the real engine.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { PrayerTimesService } from '../lib/prayerTimes';
import { PrayerPrefsStore } from '../lib/prayerPrefs';
import type { PrayerKey } from '../lib/prayerEngine';
import { dayKeyIn } from '../lib/prayerZone';
import { i18n } from '../lib/i18n';
import { dailyAyahs, dayNumber, pickForDate } from '../lib/dailyAyah';
import type { DailyAyah } from '../lib/dailyAyah';
import {
  ayahAt,
  buildWidgetData,
  glanceAt,
  needsRebuild,
  parseWidgetData,
  prayerSnapshotFrom,
  readWidgetData,
  redrawTicks,
  widgetDataFrom,
  writeWidgetData,
  WIDGET_DATA_KEY,
  WIDGET_DAYS,
  WIDGET_MAX_AGE_MS,
} from '../lib/widgetBridge';
import type { WidgetData } from '../lib/widgetBridge';

const TZ = 'Asia/Karachi'; // UTC+5, no DST
const H = 60 * 60 * 1000;

/** An instant at local clock h:m in Karachi on y-m-d. */
const pkt = (y: number, mo: number, d: number, h: number, m = 0) => Date.UTC(y, mo - 1, d, h - 5, m);

function day(y: number, mo: number, d: number, at = pkt): { dateKey: string; times: { ts: Record<PrayerKey, number> } } {
  const dateKey = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return {
    dateKey,
    times: {
      ts: {
        fajr: at(y, mo, d, 5, 40),
        sunrise: at(y, mo, d, 7, 5),
        dhuhr: at(y, mo, d, 12, 25),
        asr: at(y, mo, d, 15, 35),
        maghrib: at(y, mo, d, 17, 50),
        isha: at(y, mo, d, 19, 15),
      },
    },
  };
}

// Mon 28, Tue 29, Wed 30 Dec 2026.
const DAYS = [day(2026, 12, 28), day(2026, 12, 29), day(2026, 12, 30)];
const PRAYER = prayerSnapshotFrom(DAYS, 'Karachi', TZ)!;
const snap = (now: number, days = DAYS, locale: 'en' | 'ur' = 'en'): WidgetData =>
  widgetDataFrom(prayerSnapshotFrom(days, 'Karachi', TZ), now, locale);

beforeEach(async () => {
  await AsyncStorage.clear();
  PrayerPrefsStore._resetForTests();
  await i18n.setLocale('en');
});

describe('glanceAt — the next prayer at any instant', () => {
  it('prevAt: the salah before the next one, or the night before\'s Isha before the first Fajr', () => {
    const at14 = pkt(2026, 12, 28, 14, 0);
    expect(glanceAt(PRAYER, at14)!.prevAt).toBe(DAYS[0].times.ts.dhuhr);
    expect(glanceAt(PRAYER, DAYS[0].times.ts.asr)!.prevAt).toBe(DAYS[0].times.ts.asr); // at Asr exactly, Maghrib is next
    expect(glanceAt(PRAYER, pkt(2026, 12, 28, 22, 0))!.prevAt).toBe(DAYS[0].times.ts.isha);
    expect(glanceAt(PRAYER, pkt(2026, 12, 28, 0, 30))!.prevAt).toBe(DAYS[0].times.ts.isha - 24 * 60 * 60 * 1000);
  });

  it('between Dhuhr and Asr: Asr, today', () => {
    const now = pkt(2026, 12, 28, 14, 0);
    const g = glanceAt(PRAYER, now)!;
    expect([g.nextKey, g.nextAt, g.isTomorrow]).toEqual(['asr', DAYS[0].times.ts.asr, false]);
    expect(g.dayTimes).toEqual(DAYS[0].times.ts);
  });

  it('exactly at a prayer the next one is the following prayer', () => {
    expect(glanceAt(PRAYER, DAYS[0].times.ts.asr)!.nextKey).toBe('maghrib');
  });

  it('skips sunrise: after Fajr the next prayer is Dhuhr', () => {
    expect(glanceAt(PRAYER, pkt(2026, 12, 28, 6, 30))!.nextKey).toBe('dhuhr');
  });

  it('after Isha (the last prayer of the day): tomorrow\'s Fajr, with tomorrow\'s five times', () => {
    const now = pkt(2026, 12, 28, 21, 0);
    const g = glanceAt(PRAYER, now)!;
    expect([g.nextKey, g.nextAt, g.isTomorrow]).toEqual(['fajr', DAYS[1].times.ts.fajr, true]);
    expect(g.dayTimes).toEqual(DAYS[1].times.ts);
  });

  it('across midnight in the location\'s zone the same Fajr becomes today\'s', () => {
    const before = pkt(2026, 12, 28, 23, 59);
    const after = pkt(2026, 12, 29, 0, 1);
    expect(glanceAt(PRAYER, before)).toMatchObject({ nextKey: 'fajr', nextAt: DAYS[1].times.ts.fajr, isTomorrow: true });
    expect(glanceAt(PRAYER, after)).toMatchObject({ nextKey: 'fajr', nextAt: DAYS[1].times.ts.fajr, isTomorrow: false });
  });

  it('"tomorrow" follows the location\'s zone, not the device\'s', () => {
    // Kiritimati is UTC+14: its day starts while most devices are still on the day before.
    const KIR = 'Pacific/Kiritimati';
    const kir = (y: number, mo: number, d: number, h: number, m = 0) => Date.UTC(y, mo - 1, d, h - 14, m);
    const p = prayerSnapshotFrom([day(2026, 12, 28, kir), day(2026, 12, 29, kir)], 'Kiritimati', KIR)!;
    const now = kir(2026, 12, 29, 0, 30); // 00:30 on the 29th there; 10:30 on the 28th in UTC
    expect(dayKeyIn(KIR, now)).toBe('2026-12-29');
    expect(glanceAt(p, now)).toMatchObject({ nextKey: 'fajr', nextAt: kir(2026, 12, 29, 5, 40), isTomorrow: false });
    const lateOn28 = kir(2026, 12, 28, 22, 0);
    expect(glanceAt(p, lateOn28)).toMatchObject({ nextKey: 'fajr', isTomorrow: true });
  });

  it('at the last prayer of the snapshot, or with no prayer part: null', () => {
    expect(glanceAt(PRAYER, DAYS[2].times.ts.isha)).toBeNull();
    expect(glanceAt(null, Date.now())).toBeNull();
  });
});

describe('the verse', () => {
  const list = dailyAyahs();

  it('is picked for the device\'s local day, with or without a location', () => {
    const now = new Date(2027, 2, 14, 15, 0).getTime();
    const withPlace = widgetDataFrom(PRAYER, now, 'en');
    const noPlace = widgetDataFrom(null, now, 'en');
    expect(noPlace.prayer).toBeNull();
    expect(noPlace.ayah).toEqual(pickForDate(new Date(now), list));
    expect(withPlace.ayah).toEqual(noPlace.ayah);
    expect(noPlace.ayahDay).toBe(dayNumber(new Date(now)));
  });

  it('ayahAt keeps the stored verse during its day and re-picks after midnight', () => {
    const fake: DailyAyah = { surah: 1, ayah: 1, surahName: 'x', arabic: 'ا', en: 'e', ur: 'ا', widths: [] };
    const evening = new Date(2027, 2, 14, 23, 0).getTime();
    const d: WidgetData = { ...widgetDataFrom(null, evening, 'en'), ayah: fake };
    expect(ayahAt(d, evening)).toBe(fake);
    const nextMorning = new Date(2027, 2, 15, 0, 5).getTime();
    expect(ayahAt(d, nextMorning)).toEqual(pickForDate(new Date(nextMorning), list));
    expect(ayahAt(null, nextMorning)).toEqual(pickForDate(new Date(nextMorning), list));
  });

  it('a verse stored by an older version shows in the bundled text (Indo-Pak, with widths)', () => {
    const today = list[7];
    const old = { ...today, arabic: 'ٱلْقَدِيمُ', widths: [] };
    const evening = new Date(2027, 2, 14, 23, 0).getTime();
    const d: WidgetData = { ...widgetDataFrom(null, evening, 'en'), ayah: old };
    expect(ayahAt(d, evening)).toBe(today);
    const stored = parseWidgetData(JSON.stringify({ ...d, ayah: { ...old, widths: undefined } }))!;
    expect(stored.ayah!.widths).toEqual([]);
    expect(ayahAt(stored, evening)).toBe(today);
  });
});

describe('the snapshot', () => {
  it('drops days with a missing or broken instant, and round-trips through storage', async () => {
    const broken = { dateKey: '2026-12-31', times: { ts: { ...DAYS[0].times.ts, asr: NaN } } };
    const p = prayerSnapshotFrom([DAYS[0], broken as any, DAYS[1]], 'Karachi', TZ)!;
    expect(p.days.map((x) => x.dateKey)).toEqual(['2026-12-28', '2026-12-29']);
    expect(prayerSnapshotFrom([broken as any], 'Karachi', TZ)).toBeNull();
    const d = widgetDataFrom(p, 1, 'ur');
    await writeWidgetData(d);
    expect(await readWidgetData()).toEqual(d);
    const none = widgetDataFrom(null, 1, 'en');
    await writeWidgetData(none);
    expect(await readWidgetData()).toEqual(none);
    await writeWidgetData(null);
    expect(await readWidgetData()).toBeNull();
  });

  it('anything unexpected in storage reads as null', () => {
    for (const raw of [null, '', 'nope', '{}', '{"v":3,"updatedAt":1}', '{"v":1,"days":{},"updatedAt":1}', '{"v":2}']) {
      expect(parseWidgetData(raw as any)).toBeNull();
    }
  });

  it('a v1 snapshot (prayer only) migrates to v2 and is due a rebuild', async () => {
    const now = pkt(2026, 12, 28, 14, 0);
    const v1 = { v: 1, place: 'Karachi', tz: TZ, days: PRAYER.days, updatedAt: now };
    await AsyncStorage.setItem(WIDGET_DATA_KEY, JSON.stringify(v1));
    const d = (await readWidgetData())!;
    expect([d.v, d.locale, d.ayah, d.prayer]).toEqual([2, 'en', null, PRAYER]);
    expect(needsRebuild(d, now, 'en')).toBe(true); // no verse yet
  });

  it('is rebuilt when missing, old, from the future, in another language, on a new day, or near its end', () => {
    const now = pkt(2026, 12, 28, 14, 0);
    expect(needsRebuild(null, now, 'en')).toBe(true);
    expect(needsRebuild(snap(now), now, 'en')).toBe(false);
    expect(needsRebuild(snap(now), now, 'ur')).toBe(true);
    expect(needsRebuild(snap(now - WIDGET_MAX_AGE_MS - 1), now, 'en')).toBe(true);
    expect(needsRebuild(snap(now + 2 * H), now, 'en')).toBe(true);
    const late = pkt(2026, 12, 29, 20, 0); // only Wednesday's prayers left
    expect(needsRebuild(snap(late), late, 'en')).toBe(true);
    const evening = new Date(2026, 11, 28, 23, 50).getTime();
    expect(needsRebuild(snap(evening, DAYS.concat(day(2026, 12, 31))), evening + 20 * 60 * 1000, 'en')).toBe(true); // past local midnight
    expect(needsRebuild(widgetDataFrom(null, now, 'en'), now, 'en')).toBe(true); // a location may have been set since
  });
});

describe('redrawTicks — when a widget changes', () => {
  it('every salah after now, each midnight in the zone and on the device, in order, never sunrise', () => {
    const now = pkt(2026, 12, 28, 14, 0);
    const ticks = redrawTicks(snap(now), now);
    expect(ticks).toEqual([...ticks].sort((a, b) => a - b));
    expect(ticks[0]).toBe(DAYS[0].times.ts.asr);
    expect(ticks).toContain(DAYS[1].times.ts.fajr);
    expect(ticks).not.toContain(DAYS[1].times.ts.sunrise);
    const zoneMidnights = ticks.filter((t) => dayKeyIn(TZ, t - 5000) !== dayKeyIn(TZ, t));
    expect(zoneMidnights.length).toBeGreaterThanOrEqual(2);
    const deviceMidnights = ticks.filter((t) => new Date(t).getHours() === 0 && new Date(t).getMinutes() === 0);
    expect(deviceMidnights.length).toBeGreaterThanOrEqual(2);
    expect(ticks.every((t) => t > now)).toBe(true);
    expect(redrawTicks(null, now)).toEqual([]);
  });

  it('with no location: only the device\'s midnights (the verse still turns over)', () => {
    const now = new Date(2027, 2, 14, 15, 0).getTime();
    const ticks = redrawTicks(widgetDataFrom(null, now, 'en'), now);
    expect(ticks).toHaveLength(WIDGET_DAYS);
    expect(ticks[0]).toBe(new Date(2027, 2, 15).getTime());
  });
});

describe('the engine path (buildWidgetData)', () => {
  it('no saved location: no prayer part, but the verse and the language are there', async () => {
    await i18n.setLocale('ur');
    const now = Date.now();
    const d = await buildWidgetData(now);
    expect(d.prayer).toBeNull();
    expect(d.ayah).toEqual(pickForDate(new Date(now), dailyAyahs()));
    expect(d.locale).toBe('ur');
  });

  it('a week of the engine\'s own instants; "next" agrees with Prayer Times', async () => {
    await PrayerTimesService.saveLocation(24.8607, 67.0011, 'Karachi', { country: 'PK', tz: TZ });
    const now = Date.parse('2026-12-28T09:00:00Z'); // 14:00 in Karachi
    const d = await buildWidgetData(now);
    const p = d.prayer!;
    expect(p.days).toHaveLength(WIDGET_DAYS);
    expect(p.days[0].dateKey).toBe('2026-12-28');
    expect([p.place, p.tz]).toEqual(['Karachi', TZ]);
    for (const step of [0, 2.5 * H, 6 * H, 11 * H, 30 * H, 55 * H]) {
      const at = now + step;
      const mine = glanceAt(p, at)!;
      const theirs = (await PrayerTimesService.getNextPrayerInfo(24.8607, 67.0011, new Date(at)))!;
      expect([mine.nextKey, mine.nextAt, mine.isTomorrow]).toEqual([theirs.key, theirs.time.getTime(), theirs.isTomorrow]);
    }
  });
});
