/**
 * What the glances say (lib/widgetView, lib/glance): the widget's words in
 * English and Urdu, and the payload the native side gets for the next-prayer
 * notification, the tile and the redraw alarm.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { PrayerTimesService } from '../lib/prayerTimes';
import { PrayerPrefsStore } from '../lib/prayerPrefs';
import { SALAH_KEYS } from '../lib/prayerEngine';
import type { PrayerKey } from '../lib/prayerEngine';
import { formatInstantIn } from '../lib/prayerZone';
import { i18n, onLocaleChange } from '../lib/i18n';
import { buildWidgetData, prayerSnapshotFrom, widgetDataFrom } from '../lib/widgetBridge';
import type { WidgetData } from '../lib/widgetBridge';
import { AYAH_METRICS, AYAH_URDU_FONT, ayahLines, ayahMetrics, ayahView, countdownSpan, countdownText, widgetVerse, widgetView } from '../lib/widgetView';
import { SIGN_CHARS } from '../lib/indoPak';
import { dailyAyahs, dayNumber, pickForDate } from '../lib/dailyAyah';
import { glancePayload, PRAYER_URI, refreshGlanceNow, requestGlanceRefresh } from '../lib/glance';

const TZ = 'Asia/Karachi'; // UTC+5, no DST

/** An instant at local clock h:m in Karachi on y-m-d. */
const pkt = (y: number, mo: number, d: number, h: number, m = 0) => Date.UTC(y, mo - 1, d, h - 5, m);

function day(y: number, mo: number, d: number): { dateKey: string; times: { ts: Record<PrayerKey, number> } } {
  const dateKey = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return {
    dateKey,
    times: {
      ts: {
        fajr: pkt(y, mo, d, 5, 40),
        sunrise: pkt(y, mo, d, 7, 5),
        dhuhr: pkt(y, mo, d, 12, 25),
        asr: pkt(y, mo, d, 15, 35),
        maghrib: pkt(y, mo, d, 17, 50),
        isha: pkt(y, mo, d, 19, 15),
      },
    },
  };
}

// Mon 28, Tue 29, Wed 30 Dec 2026 and Fri 1 Jan 2027 (for Jumu'ah).
const DAYS = [day(2026, 12, 28), day(2026, 12, 29), day(2026, 12, 30)];
const snap = (now: number, days = DAYS, place = 'Karachi'): WidgetData =>
  widgetDataFrom(prayerSnapshotFrom(days, place, TZ), now, 'en');

beforeEach(async () => {
  await AsyncStorage.clear();
  PrayerPrefsStore._resetForTests();
  await i18n.setLocale('en');
});

describe('widgetView — the widget\'s words', () => {
  it('English: next prayer, full clock, the five with the next one marked', () => {
    const now = pkt(2026, 12, 28, 14, 0);
    const v = widgetView(snap(now), now);
    if (v.state !== 'ok') throw new Error('expected ok');
    expect([v.heading, v.name, v.time, v.place, v.rtl]).toEqual(['Next prayer', 'Asr', formatInstantIn(DAYS[0].times.ts.asr, TZ), 'Karachi', false]);
    expect(v.cells.map((c) => c.key)).toEqual(SALAH_KEYS);
    expect(v.cells.filter((c) => c.isNext).map((c) => c.key)).toEqual(['asr']);
    expect(v.cells[0].time).toBe('5:40'); // column clock: AM/PM only off-half
    expect(v.a11y).toContain('Asr');
  });

  it('after Isha it says Tomorrow and shows tomorrow\'s five', () => {
    const now = pkt(2026, 12, 28, 22, 0);
    const v = widgetView(snap(now), now);
    if (v.state !== 'ok') throw new Error('expected ok');
    expect([v.heading, v.name]).toEqual(['Tomorrow', 'Fajr']);
    expect(v.cells.find((c) => c.isNext)!.key).toBe('fajr');
  });

  it('Friday\'s Dhuhr is Jumu\'ah', () => {
    const fri = day(2027, 1, 1);
    const now = pkt(2027, 1, 1, 9, 0);
    const v = widgetView(snap(now, [fri, day(2027, 1, 2)]), now);
    if (v.state !== 'ok') throw new Error('expected ok');
    expect(v.name).not.toBe('Dhuhr');
    expect(v.cells.find((c) => c.key === 'dhuhr')!.name).toBe(v.name);
  });

  it('Urdu: Urdu words and the five in right-to-left order', async () => {
    await i18n.setLocale('ur');
    const now = pkt(2026, 12, 28, 14, 0);
    const v = widgetView(snap(now), now);
    if (v.state !== 'ok') throw new Error('expected ok');
    expect(v.rtl).toBe(true);
    expect(v.cells.map((c) => c.key)).toEqual([...SALAH_KEYS].reverse());
    expect(/[\u0600-\u06FF]/.test(v.heading + v.name)).toBe(true);
  });

  it('the clock stays whole in a right-to-left headline (else "AM 3:35 · عصر")', async () => {
    const now = pkt(2026, 12, 28, 14, 0);
    const en = widgetView(snap(now), now);
    if (en.state !== 'ok') throw new Error('expected ok');
    expect(en.headline).toBe(`Asr · ${en.time}`); // no marks in English
    await i18n.setLocale('ur');
    const ur = widgetView(snap(now), now);
    if (ur.state !== 'ok') throw new Error('expected ok');
    expect(ur.headline).toBe(`${ur.name} · \u200E${ur.time}\u200E`);
    const title = glancePayload(snap(now), now, true).entries[0].title;
    expect(title).toBe(`${ur.name} · \u200E${ur.time}\u200E`);
  });

  it('no location yet: asks for one', () => {
    const v = widgetView(null, Date.now());
    expect(v.state).toBe('empty');
    expect(v.heading).toBe('Open Sukoon to set your location');
    expect(widgetView(widgetDataFrom(null, Date.now(), 'en'), Date.now()).state).toBe('empty');
  });

  it('the large clock, the Arabic name, how far along, and the passed prayers', async () => {
    const now = pkt(2026, 12, 28, 14, 0);
    const v = widgetView(snap(now), now);
    if (v.state !== 'ok') throw new Error('expected ok');
    expect([v.key, v.clock, v.period, v.arabicName]).toEqual(['asr', '3:35', 'PM', 'العصر']);
    // Dhuhr 12:25 → Asr 15:35 is 190 min; at 14:00, 95 of them are gone.
    expect(v.progress).toBeCloseTo(0.5, 5);
    expect(v.cells.filter((c) => c.passed).map((c) => c.key)).toEqual(['fajr', 'dhuhr']);
    await i18n.setLocale('ur');
    const ur = widgetView(snap(now), now);
    if (ur.state !== 'ok') throw new Error('expected ok');
    expect(ur.arabicName).toBeNull(); // the Urdu name is already in that script
  });

  it('before the first Fajr the ring counts from the night before\'s Isha, and nothing is passed yet', () => {
    const now = pkt(2026, 12, 28, 0, 30);
    const v = widgetView(snap(now), now);
    if (v.state !== 'ok') throw new Error('expected ok');
    // Isha 19:15 the day before → Fajr 05:40 is 625 min; 315 of them are gone at 00:30.
    expect(v.progress).toBeCloseTo(315 / 625, 5);
    expect(v.cells.some((c) => c.passed)).toBe(false);
    // After Isha, tomorrow's five are all ahead.
    const late = widgetView(snap(pkt(2026, 12, 28, 22, 0)), pkt(2026, 12, 28, 22, 0));
    if (late.state !== 'ok') throw new Error('expected ok');
    expect(late.cells.some((c) => c.passed)).toBe(false);
  });

  it('the countdown: "in 1 h 35 m" at 14:00 before a 15:35 Asr', () => {
    const now = pkt(2026, 12, 28, 14, 0);
    const v = widgetView(snap(now), now);
    if (v.state !== 'ok') throw new Error('expected ok');
    expect(v.countdown).toBe('in 1 h 35 m');
    expect(v.a11y).toContain('in 1 h 35 m');
  });
});

describe('countdownText — coarse, in 5-minute steps rounded up', () => {
  const MIN = 60 * 1000;

  it('rounds up to the next 5 minutes, so between redraws it reads "at most"', () => {
    expect(countdownText(95 * MIN)).toBe('in 1 h 35 m');
    expect(countdownText(91 * MIN)).toBe('in 1 h 35 m');
    expect(countdownText(90 * MIN)).toBe('in 1 h 30 m');
    expect(countdownText(60 * MIN)).toBe('in 1 h');
    expect(countdownText(42 * MIN)).toBe('in 45 m');
    expect(countdownText(4 * MIN)).toBe('in 5 m');
    expect(countdownText(1)).toBe('in 5 m');
    expect(countdownText(0)).toBe('in 5 m'); // never "0"
  });

  it('Urdu reads right: "1 گھنٹے 35 منٹ میں"', async () => {
    await i18n.setLocale('ur');
    expect(countdownText(95 * MIN)).toBe('1 گھنٹے 35 منٹ میں');
    expect(countdownSpan(120 * MIN)).toBe('2 گھنٹے');
    expect(countdownSpan(10 * MIN)).toBe('10 منٹ');
  });
});

describe('glancePayload — what the native side gets', () => {
  it('the next prayers as ready-made titles, the redraw instants, and the switch', () => {
    const now = pkt(2026, 12, 28, 14, 0);
    const p = glancePayload(snap(now), now, true);
    expect(p.entries[0]).toEqual({ at: DAYS[0].times.ts.asr, title: `Asr · ${formatInstantIn(DAYS[0].times.ts.asr, TZ)}` });
    expect(p.entries.map((e) => e.at)).toEqual([...p.entries.map((e) => e.at)].sort((a, b) => a - b));
    expect(p.entries.every((e) => e.at > now)).toBe(true);
    expect(p.entries).toHaveLength(3 + 5 + 5); // Asr, Maghrib, Isha + two full days
    expect(p.ticks[0]).toBe(DAYS[0].times.ts.asr);
    expect([p.ongoing, p.text, p.uri]).toEqual([true, 'Next prayer · Karachi', PRAYER_URI]);
    expect(glancePayload(snap(now), now, false).ongoing).toBe(false);
  });

  it('no snapshot: nothing to show and nothing to wake for', () => {
    const p = glancePayload(null, Date.now(), true);
    expect([p.entries, p.ticks, p.text]).toEqual([[], [], 'Next prayer']);
  });

  it('no location yet: no prayers, but it still wakes at midnight for the new verse', () => {
    const now = pkt(2026, 12, 28, 14, 0);
    const p = glancePayload(widgetDataFrom(null, now, 'en'), now, false);
    expect([p.entries, p.text]).toEqual([[], 'Next prayer']);
    expect(p.ticks.length).toBeGreaterThan(0);
    const first = new Date(p.ticks[0]);
    expect([first.getHours(), first.getMinutes()]).toEqual([0, 0]);
  });

  it('a week ahead is capped at 35 prayers', async () => {
    await PrayerTimesService.saveLocation(24.8607, 67.0011, 'Karachi', { country: 'PK', tz: TZ });
    const now = Date.parse('2026-12-28T00:30:00Z');
    const p = glancePayload(await buildWidgetData(now), now, false);
    expect(p.entries.length).toBe(35);
  });

  it('refresh is a no-op where the native module is missing (Jest, iOS, web, old binaries)', async () => {
    expect(await refreshGlanceNow()).toBeNull();
    expect(() => requestGlanceRefresh()).not.toThrow();
  });
});

describe('ayahView — the Daily Ayah widget\'s words', () => {
  it('English: Arabic, the Saheeh translation, the reference and a link to the verse', () => {
    const now = new Date(2027, 2, 14, 9, 0).getTime();
    const a = pickForDate(new Date(now), dailyAyahs())!;
    const v = ayahView(widgetDataFrom(null, now, 'en'), now, 110)!;
    expect([v.arabic, v.translation, v.rtl, v.translationFont]).toEqual([widgetVerse(a, 0, 0, 0), a.en, false, null]);
    expect(v.reference).toBe(`${a.surahName} ${a.surah}:${a.ayah}`);
    expect(v.uri).toBe(`sukoon:///quran/${a.surah}?startAyah=${a.ayah}`);
    expect(v.brand).toBe('Sukoon');
    expect(v.a11y).toContain(v.reference);
  });

  it('Urdu: the Junagarhi translation in Nastaliq, right to left', async () => {
    await i18n.setLocale('ur');
    const now = new Date(2027, 2, 14, 9, 0).getTime();
    const v = ayahView(widgetDataFrom(null, now, 'ur'), now, 110)!;
    expect([v.translation, v.rtl, v.translationFont, v.brand]).toEqual([
      pickForDate(new Date(now), dailyAyahs())!.ur, true, AYAH_URDU_FONT, 'سکون',
    ]);
  });

  it('works from no snapshot at all (the widget was added before the app ever ran)', () => {
    expect(ayahView(null, Date.now(), 110)).not.toBeNull();
  });

  it('the line budget grows with the widget and never drops below one line each', () => {
    for (const urdu of [false, true]) {
      let prev = { arabic: 0, translation: 0 };
      for (const h of [40, 110, 180, 250, 320]) {
        const l = ayahLines(h, urdu);
        expect(l.arabic).toBeGreaterThanOrEqual(Math.max(1, prev.arabic));
        expect(l.translation).toBeGreaterThanOrEqual(Math.max(1, prev.translation));
        prev = l;
      }
    }
    expect(ayahLines(110, false)).toEqual({ arabic: 1, translation: 1 });
    // A 4×2 on a 411 dp Galaxy (373 × 260): two lines of the verse, five of the translation.
    expect(ayahLines(260, false)).toEqual({ arabic: 2, translation: 5 });
    expect(ayahLines(320, false).arabic).toBeGreaterThanOrEqual(3);
    // A 4×2 on the Pixel launcher (222 dp tall): two lines of Urdu, not one.
    expect(ayahLines(222, true)).toEqual({ arabic: 2, translation: 2 });
  });

  it('the budget fits the widget: chrome plus the lines never overflow it', () => {
    for (const urdu of [false, true]) {
      for (const short of [false, true]) {
        for (const h of [110, 125, 180, 260, 320, 400]) {
          const m = ayahMetrics(h);
          const l = ayahLines(h, urdu, short);
          const verse = short ? m.arabicLarge : m.arabic;
          const used = 2 * m.padV + m.header + m.gap + m.between + l.arabic * verse.line + l.translation * (urdu ? m.urdu : m.latin).line;
          expect(used).toBeLessThanOrEqual(h);
        }
      }
    }
  });

  it('a short verse is set larger; the compact type below 150 dp, without the ornament', () => {
    const now = new Date(2027, 2, 14, 9, 0).getTime();
    const short = dailyAyahs().find((a) => a.surah === 94 && a.ayah === 5)!;
    const long = dailyAyahs().find((a) => a.surah === 2 && a.ayah === 255)!;
    const view = (ayah: typeof short, h: number) => ayahView({ ...widgetDataFrom(null, now, 'en'), ayah, ayahDay: dayNumber(new Date(now)) }, now, h)!;
    expect(view(short, 260).arabicType).toEqual(AYAH_METRICS.regular.arabicLarge);
    expect(view(long, 260).arabicType).toEqual(AYAH_METRICS.regular.arabic);
    expect([view(long, 125).compact, view(long, 260).compact]).toEqual([true, false]);
    expect(ayahMetrics(125).ornament).toBe(false);
    expect(view(long, 260).title).toBe('Daily Ayah');
  });
});

describe('widgetVerse — the verse as a widget can write it', () => {
  const verse = (s: number, a: number) => dailyAyahs().find((x) => x.surah === s && x.ayah === a)!;
  const words = (text: string) => text.replace(/ …$/, '').split(/ (?!\u2060)/);

  it('its words only: a widget cannot draw the stop signs or the ayah number', () => {
    for (const a of dailyAyahs()) {
      const text = widgetVerse(a, 0, 0, 0);
      for (const ch of text) expect(SIGN_CHARS.includes(ch.codePointAt(0)!)).toBe(false);
      expect(text).not.toMatch(/[\u0660-\u0669\u06DD\u06F0-\u06F9]/);
      expect(words(text)).toHaveLength(a.widths.length);
    }
    expect(widgetVerse(verse(94, 5), 0, 0, 0)).not.toMatch(/\u06D9/);
  });

  it('a word written in pieces keeps its pieces on one line (a word joiner after its space)', () => {
    const pieces = dailyAyahs().map((a) => widgetVerse(a, 0, 0, 0)).filter((t) => t.includes(' \u2060'));
    expect(pieces.length).toBeGreaterThan(0);
    for (const t of pieces) expect(t).not.toMatch(/\u2060 |\u2060$/);
  });

  it('a long verse ends after a whole word, with room for " …", and uses all the room it has', () => {
    const kursi = verse(2, 255);
    const all = words(widgetVerse(kursi, 0, 0, 0));
    for (const [size, width, lines] of [[19, 300, 1], [21, 330, 2], [21, 260, 4]] as const) {
      const text = widgetVerse(kursi, size, width, lines);
      expect(text.endsWith(' …')).toBe(true);
      const k = words(text).length;
      expect(words(text)).toEqual(all.slice(0, k)); // the first k words, each whole
      // Set at 90% of the width, the k words and the … take `lines` lines; one word more would not.
      const room = (0.9 * width) / size;
      const fill = (ws: number[]) => ws.reduce((acc, w) => {
        const [n, used] = acc;
        return n && used + 0.099 + w <= room ? [n, used + 0.099 + w] : [n + 1, w];
      }, [0, 0])[0];
      expect(fill([...kursi.widths.slice(0, k), 1.0])).toBeLessThanOrEqual(lines);
      expect(fill([...kursi.widths.slice(0, k + 1), 1.0])).toBeGreaterThan(lines);
    }
  });

  it('a verse that fits is whole, with no …; without widths Android ends it', () => {
    expect(widgetVerse(verse(94, 5), 25, 330, 2)).toBe(widgetVerse(verse(94, 5), 0, 0, 0));
    expect(widgetVerse({ ...verse(2, 255), widths: [] }, 19, 300, 1)).toBe(widgetVerse(verse(2, 255), 0, 0, 0));
  });
});

describe('language changes', () => {
  it('onLocaleChange runs after setLocale (the app redraws the widgets then), and unsubscribes', async () => {
    const seen: string[] = [];
    const off = onLocaleChange((loc) => seen.push(loc));
    await i18n.setLocale('ur');
    off();
    await i18n.setLocale('en');
    expect(seen).toEqual(['ur']);
  });
});
