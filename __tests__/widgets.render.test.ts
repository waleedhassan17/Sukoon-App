/**
 * The widgets as Android draws them: each one built into the library's widget
 * tree (the same buildWidgetTree the native renderer is fed) and snapshotted,
 * in English and Urdu, at the sizes a 411 dp Galaxy gives them (2×2 181 × 260,
 * 4×2 373 × 260, 4×1 373 × 125) and the smallest a launcher may, with a short
 * and a long verse.
 *
 * A changed snapshot means the widget looks different: check it on a device
 * (docs/android-widget.md) before updating it with `npx jest -u`.
 */

import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { i18n } from '../lib/i18n';
import type { PrayerKey } from '../lib/prayerEngine';
import { dailyAyahs, dayNumber } from '../lib/dailyAyah';
import { prayerSnapshotFrom, widgetDataFrom } from '../lib/widgetBridge';
import type { WidgetData } from '../lib/widgetBridge';
import { AYAH_ARABIC_FONT, AYAH_METRICS, AYAH_URDU_FONT } from '../lib/widgetView';
import { DARK, LIGHT, WIDGET_RADIUS } from '../widgets/palette';
import { renderWidgetFor } from '../widgets/render';
import { ringSvg } from '../widgets/art';
import { clockWidth, heroFit, mediumPlan, nameWidth } from '../widgets/PrayerWidget';
import { widgetView } from '../lib/widgetView';

const { buildWidgetTree } = require('react-native-android-widget') as {
  buildWidgetTree: (el: React.JSX.Element) => Tree;
};

interface Tree {
  type: string;
  props: Record<string, any>;
  children?: Tree[];
}

const TZ = 'Asia/Karachi';
const pkt = (y: number, mo: number, d: number, h: number, m = 0) => Date.UTC(y, mo - 1, d, h - 5, m);

function day(y: number, mo: number, d: number) {
  const dateKey = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const ts: Record<PrayerKey, number> = {
    fajr: pkt(y, mo, d, 5, 40),
    sunrise: pkt(y, mo, d, 7, 5),
    dhuhr: pkt(y, mo, d, 12, 25),
    asr: pkt(y, mo, d, 15, 35),
    maghrib: pkt(y, mo, d, 17, 50),
    isha: pkt(y, mo, d, 19, 15),
  };
  return { dateKey, times: { ts } };
}

// Monday 28 Dec 2026, 14:00 in Karachi: next is Asr at 15:35, "in 1 h 35 m".
const NOW = pkt(2026, 12, 28, 14, 0);
const PRAYER = prayerSnapshotFrom([day(2026, 12, 28), day(2026, 12, 29), day(2026, 12, 30)], 'Karachi', TZ);

function withVerse(surah: number, ayah: number, locale: 'en' | 'ur'): WidgetData {
  const verse = dailyAyahs().find((a) => a.surah === surah && a.ayah === ayah)!;
  return { ...widgetDataFrom(PRAYER, NOW, locale), ayah: verse, ayahDay: dayNumber(new Date(NOW)) };
}

const SMALL = { width: 181, height: 260 };
const MEDIUM = { width: 373, height: 260 };
const WIDE = { width: 373, height: 125 };
const TINY = { width: 110, height: 110 };
const AYAH = { width: 373, height: 260 };
const AYAH_SHORT = { width: 373, height: 125 };

function tree(name: string, data: WidgetData | null, size: { width: number; height: number }, theme: 'light' | 'dark' = 'light'): Tree {
  return buildWidgetTree(renderWidgetFor(name, data, NOW, size)[theme]);
}

/** Every node of `type`, in drawing order. */
function all(t: Tree, type: string, out: Record<string, any>[] = []): Record<string, any>[] {
  if (t.type === type) out.push(t.props);
  for (const c of t.children ?? []) all(c, type, out);
  return out;
}
const texts = (t: Tree) => all(t, 'TextWidget');
const words = (t: Tree) => texts(t).map((p) => p.text);
/** The tiles: the filled layouts that hold a prayer's name and time. */
function tiles(t: Tree, out: Tree[] = []): Tree[] {
  const kids = (t.children ?? []).filter((c) => c.type === 'TextWidget');
  if (t.type === 'LinearLayoutWidget' && t.props.backgroundColor && kids.length === 2) out.push(t);
  for (const c of t.children ?? []) tiles(c, out);
  return out;
}
const tileText = (tile: Tree, i: number) => tile.children!.filter((k) => k.type === 'TextWidget')[i].props;

beforeEach(async () => {
  await AsyncStorage.clear();
  await i18n.setLocale('en');
});

describe('every widget', () => {
  it('is one rounded, clipped frame: the gradient, the art behind, the content on top; type in dp', async () => {
    for (const locale of ['en', 'ur'] as const) {
      await i18n.setLocale(locale);
      for (const [name, data, size] of [
        ['Prayer', widgetDataFrom(PRAYER, NOW, locale), SMALL],
        ['Prayer', widgetDataFrom(PRAYER, NOW, locale), MEDIUM],
        ['Prayer', widgetDataFrom(null, NOW, locale), SMALL],
        ['DailyAyah', withVerse(13, 28, locale), AYAH],
      ] as const) {
        const t = tree(name, data, size);
        expect(t.type).toBe('FrameLayoutWidget');
        expect([t.props.overflow, t.props.borderRadius.topLeft]).toEqual(['hidden', WIDGET_RADIUS]);
        expect(t.props.backgroundGradient).toEqual({ from: LIGHT.from, to: LIGHT.to, orientation: 'TL_BR' });
        expect(t.children!.map((c) => c.type)).toEqual(['SvgWidget', 'LinearLayoutWidget']);
        expect(t.children![0].props.svgString).toMatch(/^<svg [^>]*width="\d+(\.\d+)?" height="\d+(\.\d+)?"/);
        expect(texts(t).every((p) => p.allowFontScaling === false)).toBe(true);
      }
    }
  });

  it('dark uses the dark tokens', () => {
    for (const [name, data, size] of [
      ['Prayer', widgetDataFrom(PRAYER, NOW, 'en'), SMALL],
      ['DailyAyah', withVerse(94, 5, 'en'), AYAH],
    ] as const) {
      const dark = tree(name, data, size, 'dark');
      expect(dark.props.backgroundGradient).toEqual({ from: DARK.from, to: DARK.to, orientation: 'TL_BR' });
      expect(dark.children![0].props.svgString).toContain(DARK.goldHex);
    }
    expect(tree('Prayer', widgetDataFrom(PRAYER, NOW, 'en'), SMALL, 'dark')).toMatchSnapshot();
  });
});

describe('Prayer widget', () => {
  it('small (2×2), English: label and ring, the name in English and Arabic, the clock, the countdown, the place', () => {
    const t = tree('Prayer', widgetDataFrom(PRAYER, NOW, 'en'), SMALL);
    expect(t.props.clickAction).toBe('OPEN_URI');
    expect(t.props.clickActionData).toEqual({ uri: 'sukoon:///tools/prayer' });
    expect(words(t)).toEqual(['NEXT PRAYER', 'Asr', 'العصر', '3:35', 'PM', 'in 1 h 35 m', 'Karachi']);
    expect(texts(t)[2].fontFamily).toBe(AYAH_ARABIC_FONT);
    // The backdrop, the ring (half full: Dhuhr 12:25 → Asr 15:35 at 14:00) and the pin.
    const svgs = all(t, 'SvgWidget');
    expect(svgs).toHaveLength(3);
    expect(svgs[1].svgString).toMatch(/<path d="M[\d.]+ [\d.]+A[\d.]+ [\d.]+ 0 0 1 /); // under half: the short way round
    expect(t).toMatchSnapshot();
  });

  it('small, shorter: the Arabic steps out first, then the place; the smallest keeps the name, clock and countdown', () => {
    const at = (height: number) => words(tree('Prayer', widgetDataFrom(PRAYER, NOW, 'en'), { width: 181, height }));
    expect(at(210)).toEqual(['NEXT PRAYER', 'Asr', '3:35', 'PM', 'in 1 h 35 m', 'Karachi']);
    expect(at(175)).toEqual(['NEXT PRAYER', 'Asr', '3:35', 'PM', 'in 1 h 35 m']);
    const tiny = tree('Prayer', widgetDataFrom(PRAYER, NOW, 'en'), TINY);
    expect(words(tiny)).toEqual(['NEXT PRAYER', 'Asr', '3:35', 'PM', 'in 1 h 35 m']);
    expect(all(tiny, 'SvgWidget')).toHaveLength(1); // no room for the ring
  });

  it('medium (4×2), English: header with place and countdown, the hero row, five tiles with glyphs', () => {
    const t = tree('Prayer', widgetDataFrom(PRAYER, NOW, 'en'), MEDIUM);
    expect(words(t).slice(0, 6)).toEqual(['NEXT PRAYER · KARACHI', 'in 1 h 35 m', 'Asr', 'العصر', '3:35', 'PM']);
    const row = tiles(t);
    expect(row.map((c) => tileText(c, 0).text)).toEqual(['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha']);
    // The next one in solid gold; the passed ones (Fajr, Dhuhr) quieter than the ones to come.
    expect(row.map((c) => c.props.backgroundColor === LIGHT.gold)).toEqual([false, false, true, false, false]);
    expect(tileText(row[0], 1).color).toBe(tileText(row[1], 1).color);
    expect(tileText(row[0], 1).color).not.toBe(tileText(row[3], 1).color);
    expect(row.every((c) => c.children![0].type === 'SvgWidget')).toBe(true);
    expect(t).toMatchSnapshot();
  });

  it('wide (4×1): no header, the countdown under the clock, tiles without glyphs', () => {
    const t = tree('Prayer', widgetDataFrom(PRAYER, NOW, 'en'), WIDE);
    expect(words(t).slice(0, 4)).toEqual(['Asr', '3:35', 'PM', 'in 1 h 35 m']);
    expect(tiles(t)).toHaveLength(5);
    expect(tiles(t).every((c) => c.children!.every((k) => k.type === 'TextWidget'))).toBe(true);
    expect(t).toMatchSnapshot();
  });

  it('medium, Urdu: right to left, the five reversed, no Arabic second name', async () => {
    await i18n.setLocale('ur');
    const t = tree('Prayer', widgetDataFrom(PRAYER, NOW, 'ur'), MEDIUM);
    const w = words(t);
    expect(w[0]).toBe('1 گھنٹے 35 منٹ میں'); // the countdown leads in RTL
    expect(w).not.toContain('العصر');
    expect(texts(t).find((p) => p.text === i18n.t('prayer.name.asr'))!.textAlign).toBe('right');
    expect(tileText(tiles(t)[0], 0).text).toBe(i18n.t('prayer.name.isha'));
    expect(t).toMatchSnapshot();
  });

  it('small, Urdu: right-aligned, and the label not letter-spaced (that would break the joined script)', async () => {
    await i18n.setLocale('ur');
    const t = tree('Prayer', widgetDataFrom(PRAYER, NOW, 'ur'), SMALL);
    expect(texts(t).every((p) => p.letterSpacing === undefined)).toBe(true);
    expect(texts(t)[0].textAlign).toBe('right');
    expect(t).toMatchSnapshot();
  });

  it('the ring fills clockwise from the top (an explicit arc: renderers disagree on which way a circle runs)', () => {
    const c = { goldHex: LIGHT.goldHex, inkHex: LIGHT.inkHex };
    const end = (f: number) => {
      const m = /<path d="M([\d.]+) ([\d.]+)A[\d.]+ [\d.]+ 0 ([01]) 1 ([\d.]+) ([\d.]+)"/.exec(ringSvg('asr', 40, f, c))!;
      return { x0: +m[1], y0: +m[2], large: m[3], x: +m[4], y: +m[5] };
    };
    const q = end(0.25); // a quarter on: three o'clock
    expect([q.x0, q.large]).toEqual([20, '0']);
    expect(q.x).toBeGreaterThan(q.x0);
    expect(q.y).toBeCloseTo(20, 1);
    expect(end(0.75).large).toBe('1');
    expect(end(0.75).x).toBeLessThan(20); // nine o'clock
    expect(ringSvg('asr', 40, 0, c)).not.toContain('<path d="M20'); // nothing gone yet: no arc
  });

  it('the hero row fits its width: at 3 columns the clock, ring and name step down before "Maghrib" would truncate', () => {
    const at = pkt(2026, 12, 28, 16, 0); // next is Maghrib
    const v = widgetView(widgetDataFrom(PRAYER, at, 'en'), at);
    if (v.state !== 'ok') throw new Error('expected ok');
    for (const width of [240, 260, 290, 373]) {
      const p = mediumPlan({ width, height: 220 }, true);
      const h = heroFit(v, p, width);
      const used = (h.ring ? h.ring + (h.ring >= 46 ? 14 : 10) : 0) + nameWidth(v, h.name) + 12 + clockWidth(v, h.clock, p.period);
      expect(used).toBeLessThanOrEqual(width - 2 * p.pad[1]);
      if (width === 373) expect(h).toEqual({ ring: p.ring, name: p.name, clock: p.clock }); // a 4×2 keeps the full sizes
    }
  });

  it('a saved place with no name: no place line, nothing breaks', () => {
    const nameless = prayerSnapshotFrom([day(2026, 12, 28), day(2026, 12, 29)], '', TZ);
    const t = tree('Prayer', widgetDataFrom(nameless, NOW, 'en'), SMALL);
    expect(words(t)).toEqual(['NEXT PRAYER', 'Asr', 'العصر', '3:35', 'PM', 'in 1 h 35 m']);
    expect(words(tree('Prayer', widgetDataFrom(nameless, NOW, 'en'), MEDIUM))[0]).toBe('NEXT PRAYER');
  });

  it('no location yet: asks for one, in both languages', async () => {
    const en = tree('Prayer', widgetDataFrom(null, NOW, 'en'), SMALL);
    expect(words(en)).toEqual(['Open Sukoon to set your location', 'Tap to open']);
    expect(en).toMatchSnapshot();
    await i18n.setLocale('ur');
    const ur = tree('Prayer', null, MEDIUM);
    expect(words(ur)).toEqual([i18n.t('glance.widget.setLocation'), i18n.t('glance.widget.tapToOpen')]);
    expect(ur).toMatchSnapshot();
  });
});

describe('Daily Ayah widget', () => {
  it('short verse (94:5), English: mark and reference, the verse set large, the ornament, the translation', () => {
    const t = tree('DailyAyah', withVerse(94, 5, 'en'), AYAH);
    const [label, reference, arabic, translation] = texts(t);
    expect([label.text, reference.text]).toEqual(['SUKOON · DAILY AYAH', 'Ash-Sharh 94:5']);
    expect([arabic.fontFamily, arabic.textAlign, arabic.fontSize, arabic.lineHeight]).toEqual([
      AYAH_ARABIC_FONT, 'center', AYAH_METRICS.regular.arabicLarge.size, AYAH_METRICS.regular.arabicLarge.line,
    ]);
    expect([translation.fontFamily, translation.textAlign]).toEqual([undefined, 'center']);
    expect(all(t, 'SvgWidget').some((s) => s.svgString.includes('<path d="M0 5H'))).toBe(true); // the ornament
    expect(t.props.clickActionData).toEqual({ uri: 'sukoon:///quran/94?startAyah=5' });
    expect(t).toMatchSnapshot();
  });

  it('long verse (Ayat al-Kursi), English: ends after a whole word with … at the line budget', () => {
    const [, , arabic, translation] = texts(tree('DailyAyah', withVerse(2, 255, 'en'), AYAH));
    expect([arabic.maxLines, arabic.truncate, translation.maxLines, translation.truncate]).toEqual([2, 'END', 5, 'END']);
    expect(arabic.fontSize).toBe(AYAH_METRICS.regular.arabic.size);
    const short = tree('DailyAyah', withVerse(2, 255, 'en'), AYAH_SHORT);
    const [, , a1, t1] = texts(short);
    expect([a1.maxLines, t1.maxLines]).toEqual([1, 2]);
    // Cut by the line budget after a whole word, not by Android inside one.
    expect(a1.text.endsWith(' …')).toBe(true);
    expect(arabic.text.endsWith(' …')).toBe(true);
    expect(all(short, 'SvgWidget')).toHaveLength(2); // the backdrop and the mark; no ornament when this short
    expect(short).toMatchSnapshot();
  });

  it('short verse, Urdu: Junagarhi in Nastaliq, the mark and reference mirrored', async () => {
    await i18n.setLocale('ur');
    const t = tree('DailyAyah', withVerse(94, 5, 'ur'), AYAH);
    const [reference, label, arabic, translation] = texts(t);
    expect(arabic.fontFamily).toBe(AYAH_ARABIC_FONT);
    expect([translation.fontFamily, translation.textAlign]).toEqual([AYAH_URDU_FONT, 'center']);
    expect(translation.text).toBe(dailyAyahs().find((a) => a.surah === 94 && a.ayah === 5)!.ur);
    expect([label.text, reference.text]).toEqual(['سکون · آج کی آیت', 'Ash-Sharh 94:5']);
    expect(label.letterSpacing).toBeUndefined();
    expect(t).toMatchSnapshot();
  });

  it('long verse, Urdu', async () => {
    await i18n.setLocale('ur');
    expect(tree('DailyAyah', withVerse(2, 255, 'ur'), AYAH)).toMatchSnapshot();
  });

  it('draws with no snapshot at all (the list ships with the app)', () => {
    expect(texts(tree('DailyAyah', null, AYAH)).length).toBe(4);
  });
});
