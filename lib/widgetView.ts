/**
 * What the home-screen widgets say, as plain strings (pure; tested in
 * __tests__/glance.test.ts and __tests__/widgets.render.test.ts).
 * widgets/PrayerWidget and widgets/AyahWidget only lay this out, so the
 * wording, the countdown, the RTL order, the "next" highlight and the verse's
 * line budget are decided here, where they can be tested without Android.
 */

import { i18n, ltr, t } from './i18n';
import { SALAH_KEYS } from './prayerEngine';
import type { PrayerKey } from './prayerEngine';
import { prayerNameKey } from './prayerFormat';
import { formatInstantIn } from './prayerZone';
import { columnClock } from './timetable';
import { ayahDeepLink, ayahReference } from './dailyAyah';
import type { DailyAyah } from './dailyAyah';
import { tokenizeIndoPak } from './indoPak';
import { splitWordSet } from './mushafService';
import { prayerArabicName } from '@/components/prayer/prayerStyle';
import { ayahAt, glanceAt } from './widgetBridge';
import type { WidgetData } from './widgetBridge';

export interface WidgetCell {
  key: PrayerKey;
  name: string;
  /** Column clock: AM/PM only where a time falls in the other half of the day. */
  time: string;
  isNext: boolean;
  /** Already prayed-for time today (drawn quieter). */
  passed: boolean;
}

export type WidgetView =
  | {
      state: 'ok';
      /** The next prayer. */
      key: PrayerKey;
      /** "Next prayer", or "Tomorrow" after Isha. */
      heading: string;
      name: string;
      /** The prayer's name in Arabic (Jumu'ah on Fridays), under the English one; null in Urdu, already in that script. */
      arabicName: string | null;
      /** Full clock, e.g. "3:45 PM". */
      time: string;
      /** The same split for a large clock and a small period: "3:45" and "PM". */
      clock: string;
      period: string;
      /** "Asr · 3:45 PM", the clock kept whole in a right-to-left line. */
      headline: string;
      /** Coarse countdown, e.g. "in 1 h 20 m" (see `countdownText`). */
      countdown: string;
      /** How far from the last prayer to this one now is, 0..1 (the ring around its glyph). */
      progress: number;
      place: string;
      /** The five salah of the next prayer's day, in reading order (reversed in RTL). */
      cells: WidgetCell[];
      rtl: boolean;
      a11y: string;
    }
  | {
      state: 'empty';
      heading: string;
      hint: string;
      rtl: boolean;
      a11y: string;
    };

const STEP_MS = 5 * 60 * 1000;

/**
 * "1 h 20 m" for the time left, rounded UP to the 5-minute step. The widget is
 * a picture, redrawn every 5 minutes while the phone is awake at the instants
 * this steps down (prayer − 5 min, − 10 min, …), so between redraws it always
 * reads "at most this long", and it is exact at each redraw.
 */
export function countdownSpan(ms: number): string {
  const totalMin = Math.max(1, Math.ceil(ms / STEP_MS)) * 5;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h && m) return t('glance.span.hm', { h, m });
  if (h) return t('glance.span.h', { h });
  return t('glance.span.m', { m });
}

/** "in 1 h 20 m" / "1 گھنٹے 20 منٹ میں". */
export function countdownText(ms: number): string {
  return t('glance.widget.in', { span: countdownSpan(ms) });
}

export function widgetView(d: WidgetData | null, now: number): WidgetView {
  const rtl = i18n.isRTL();
  const g = glanceAt(d?.prayer, now);
  if (!g) {
    const heading = t('glance.widget.setLocation');
    const hint = t('glance.widget.tapToOpen');
    return { state: 'empty', heading, hint, rtl, a11y: `${heading}. ${hint}` };
  }
  const tz = g.tz || null;
  const name = t(prayerNameKey(g.nextKey, new Date(g.nextAt)));
  const time = formatInstantIn(g.nextAt, tz);
  const [, clock = time, period = ''] = /^(\S+)\s+(\S+)$/.exec(time) ?? [];
  const arabicName = i18n.getLocale() === 'ur' ? null : prayerArabicName(g.nextKey, new Date(g.nextAt));
  const span = g.nextAt - g.prevAt;
  const progress = span > 0 ? Math.min(1, Math.max(0, (now - g.prevAt) / span)) : 0;
  const heading = g.isTomorrow ? t('glance.widget.tomorrow') : t('glance.widget.next');
  const countdown = countdownText(g.nextAt - now);
  const cells: WidgetCell[] = SALAH_KEYS.map((key) => ({
    key,
    name: t(prayerNameKey(key, new Date(g.dayTimes[key]))),
    time: columnClock(key, g.dayTimes[key], tz),
    isNext: key === g.nextKey,
    passed: g.dayTimes[key] <= now,
  }));
  if (rtl) cells.reverse();
  const headline = t('glance.title', { name, time: ltr(time) });
  const a11y = `${t('glance.widget.a11y', { name, time })}, ${countdown}` + (g.place ? ` · ${g.place}` : '');
  return { state: 'ok', key: g.nextKey, heading, name, arabicName, time, clock, period, headline, countdown, progress, place: g.place, cells, rtl, a11y };
}

// ── Daily Ayah ──────────────────────────────────────────────────────────

/**
 * Font names the widget library looks up in android assets/fonts (app.json plugin `fonts`).
 * AlQalamQuran is the Arabic the whole app uses (the reader, the Home card, shares).
 */
export const AYAH_ARABIC_FONT = 'AlQalamQuran';
export const AYAH_URDU_FONT = 'JameelNooriNastaleeq';

/** Shorter than this (dp), the Daily Ayah drops its ornament and tightens its type. */
export const AYAH_COMPACT_BELOW = 150;

export interface Type {
  size: number;
  /** Exact line height (dp; the widget's text does not follow the phone's font scale, so this holds). */
  line: number;
}

export interface AyahMetrics {
  padV: number;
  padH: number;
  /** The label · reference row, and the gap under it. */
  header: number;
  gap: number;
  /** The room between verse and translation: the ornament (10 dp) and its margins, or a plain gap. */
  between: number;
  ornament: boolean;
  arabic: Type;
  /** A short verse, which one line holds, is set larger. */
  arabicLarge: Type;
  latin: Type;
  urdu: Type;
}

/** Up to this many characters (letters and marks) a verse counts as short. */
export const SHORT_VERSE = 60;

/** The Daily Ayah's type and spacing (dp): what widgets/AyahWidget draws and what the line budget counts. */
export const AYAH_METRICS: { regular: AyahMetrics; compact: AyahMetrics } = {
  regular: {
    padV: 16, padH: 18, header: 16, gap: 6, between: 10 + 2 * 8, ornament: true,
    arabic: { size: 21, line: 38 }, arabicLarge: { size: 25, line: 44 }, latin: { size: 13.5, line: 19 }, urdu: { size: 15, line: 30 },
  },
  compact: {
    padV: 10, padH: 16, header: 16, gap: 2, between: 4, ornament: false,
    arabic: { size: 19, line: 34 }, arabicLarge: { size: 21, line: 37 }, latin: { size: 12.5, line: 17 }, urdu: { size: 14, line: 26 },
  },
};

export function ayahMetrics(height: number): AyahMetrics {
  return height < AYAH_COMPACT_BELOW ? AYAH_METRICS.compact : AYAH_METRICS.regular;
}

/** The verse's share of the room (the translation has the rest): the Arabic comes first. */
const VERSE_SHARE = 0.58;

/**
 * Slack for the font padding Android adds above the first line and below the
 * last. Measured on the emulator: a 222 dp card with two verse lines and one
 * Nastaliq line left 42 dp under the ink, so a second 30 dp line fits; 8 dp of
 * slack had dropped it.
 */
const SLACK = 4;

/**
 * How many lines the verse and its translation get in a widget `height` dp
 * tall: a little over half the room for the Arabic (one to four lines), the rest for
 * the translation (at least one). Longer text ends in "…"; a tap opens the
 * reader at the verse.
 */
export function ayahLines(height: number, urdu: boolean, short = false): { arabic: number; translation: number } {
  const m = ayahMetrics(height);
  const verse = short ? m.arabicLarge : m.arabic;
  const room = Math.max(0, height - 2 * m.padV - m.header - m.gap - m.between - SLACK);
  const arabic = Math.min(4, Math.max(1, Math.floor((room * VERSE_SHARE) / verse.line)));
  const line = (urdu ? m.urdu : m.latin).line;
  const translation = Math.max(1, Math.floor((room - arabic * verse.line) / line));
  return { arabic, translation };
}

/** AlQalamQuran's space, in em (assets/mushaf/metrics.json `space`). */
const SPACE_EM = 0.099;

/**
 * The share of a line the budget fills: Android breaks the lines itself (and balances them),
 * so a verse counted to fit at 90% of the width fits at 100% too.
 */
const LINE_FILL = 0.9;

/** Room for the " …" that ends a cut verse (the font has no …, so the system font draws it), in em. */
const ELLIPSIS_EM = 1.0;

/**
 * A space inside a word written in pieces (ذٰ لِكَ) carries U+2060 WORD JOINER, which draws
 * nothing and lets no line break beside it, so the word stays on one line (as in the reader).
 */
const IN_WORD = ' \u2060';

/** Lines `widths` (em, with a space between) fill at `room` em a line, as words are set. */
function linesFilled(widths: readonly number[], room: number): number {
  let lines = 0;
  let used = 0;
  for (const w of widths) {
    if (lines && used + SPACE_EM + w <= room) {
      used += SPACE_EM + w;
    } else {
      lines++;
      used = w;
    }
  }
  return lines;
}

/**
 * The verse as the widget writes it: plain text, so its words alone (the stop signs and the
 * ayah number need the boxes QuranText draws them in, which a widget cannot), with a word
 * written in pieces kept on one line. When the words take more than `lines` lines of `width`
 * dp at `size` dp, the verse ends after the last whole word that leaves room for " …", never
 * inside a word (a cut word is not a word of the Quran). Without widths (a snapshot written
 * before they existed) the whole verse is given, and Android ends it.
 */
export function widgetVerse(a: Pick<DailyAyah, 'arabic' | 'widths'>, size: number, width: number, lines: number): string {
  const words = tokenizeIndoPak(a.arabic, splitWordSet())
    .filter((t) => t.kind === 'word')
    .map((t) => t.text.trim().replace(/ /g, IN_WORD));
  const widths = a.widths || [];
  if (widths.length !== words.length || !(width > 0) || !(size > 0)) return words.join(' ');
  const room = (width * LINE_FILL) / size;
  if (linesFilled(widths, room) <= lines) return words.join(' ');
  let k = words.length - 1;
  while (k > 1 && linesFilled([...widths.slice(0, k), ELLIPSIS_EM], room) > lines) k--;
  return `${words.slice(0, k).join(' ')} …`;
}

export interface AyahView {
  arabic: string;
  /** In the app language: Saheeh International or Muhammad Junagarhi. */
  translation: string;
  /** "Ash-Sharh 94:5". */
  reference: string;
  brand: string;
  /** "Daily Ayah", the label beside the mark. */
  title: string;
  rtl: boolean;
  compact: boolean;
  /** Font for the translation (null = the system font). */
  translationFont: string | null;
  /** The verse's type: larger for a short verse. */
  arabicType: Type;
  lines: { arabic: number; translation: number };
  /** Opens the reader at the verse. */
  uri: string;
  a11y: string;
}

/**
 * What the Daily Ayah widget says at `now` in a widget `width` × `height` dp. Null only if the
 * bundled list is empty.
 */
export function ayahView(d: WidgetData | null, now: number, height: number, width = 0): AyahView | null {
  const a = ayahAt(d, now);
  if (!a) return null;
  const urdu = i18n.getLocale() === 'ur';
  const translation = urdu ? a.ur : a.en;
  const reference = ayahReference(a);
  const whole = widgetVerse(a, 0, 0, 0);
  const short = whole.length <= SHORT_VERSE;
  const m = ayahMetrics(height);
  const arabicType = short ? m.arabicLarge : m.arabic;
  const lines = ayahLines(height, urdu, short);
  return {
    arabic: width > 0 ? widgetVerse(a, arabicType.size, width - 2 * m.padH, lines.arabic) : whole,
    translation,
    reference,
    brand: t('glance.ayah.brand'),
    title: t('glance.ayah.title'),
    rtl: i18n.isRTL(),
    compact: height < AYAH_COMPACT_BELOW,
    translationFont: urdu ? AYAH_URDU_FONT : null,
    arabicType,
    lines,
    uri: ayahDeepLink(a),
    a11y: `${t('glance.ayah.a11y')}, ${reference}. ${translation}`,
  };
}
