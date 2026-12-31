/**
 * "Sukoon · Prayer Times", one widget that adapts to its size:
 *
 *   small  (2×2)   the next prayer, its glyph in a ring that fills towards it,
 *                  its Arabic name, a large clock, the countdown and the place
 *   medium (4×2+)  the same as one hero row, then the day's five times as
 *                  tiles, the next one in solid gold and the passed ones quieter
 *
 * Both step down (fewer lines, smaller type) on shorter widgets, so nothing is
 * ever cut off. Behind them: the emerald hero gradient, a soft glow and a faint
 * eight-fold rosette (widgets/art.ts).
 *
 * Words come from lib/widgetView (pure, tested); this file only lays them out.
 * Tapping anywhere opens Prayer Times. With no location yet it says so.
 *
 * Loaded lazily, only on Android builds that have the widget library (see
 * widgets/widgetTaskHandler.ts and lib/glance.ts).
 */

import React from 'react';
import { FlexWidget, OverlapWidget, SvgWidget, TextWidget } from 'react-native-android-widget';
import type { TextWidgetStyle } from 'react-native-android-widget';
import { PRAYER_URI } from '@/lib/glance';
import type { WidgetData } from '@/lib/widgetBridge';
import { AYAH_ARABIC_FONT, widgetView } from '@/lib/widgetView';
import type { WidgetCell, WidgetView } from '@/lib/widgetView';
import { backdropSvg, glyphSvg, pinBadgeSvg, pinSvg, ringSvg } from './art';
import { DARK, LIGHT, WIDGET_RADIUS } from './palette';
import type { Palette } from './palette';

/** Narrower than this (dp) is the small layout. */
export const MEDIUM_MIN_WIDTH = 200;

const OPEN = { clickAction: 'OPEN_URI', clickActionData: { uri: PRAYER_URI } } as const;

type Ok = Extract<WidgetView, { state: 'ok' }>;
interface Size {
  width: number;
  height: number;
}

/**
 * Text as the widget draws it. Sizes are dp, not sp: the widget is a fixed
 * picture laid out to fit, so it does not follow the phone's font scale.
 */
function Text({ text, style, lines = 1 }: { text: string; style: TextWidgetStyle; lines?: number }) {
  return <TextWidget text={text} maxLines={lines} truncate="END" allowFontScaling={false} style={style} />;
}

/** A small capital label ("NEXT PRAYER"); letter-spaced in Latin only (spacing breaks joined scripts). */
function Label({ text, c, rtl, tight }: { text: string; c: Palette; rtl: boolean; tight?: boolean }) {
  return (
    <Text
      text={rtl ? text : text.toUpperCase()}
      style={{
        fontSize: rtl ? 12 : tight ? 9.5 : 10.5,
        fontWeight: '600',
        color: c.muted,
        ...(rtl ? {} : { letterSpacing: tight ? 0.5 : 1.3 }),
        textAlign: rtl ? 'right' : 'left',
        width: 'match_parent',
      }}
    />
  );
}

/** Takes the room its row has left. */
function Grow({ children }: { children: React.ReactNode }) {
  return <FlexWidget style={{ flex: 1, flexDirection: 'column' }}>{children}</FlexWidget>;
}

/** Children in reading order: left to right, or right to left in RTL. */
function Row({ rtl, children }: { rtl: boolean; children: React.ReactNode[] }) {
  const kids = children.filter(Boolean);
  return (
    <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent' }}>
      {rtl ? kids.reverse() : kids}
    </FlexWidget>
  );
}

function Gap({ size, across }: { size: number; across?: boolean }) {
  return <FlexWidget style={across ? { width: size, height: 1 } : { width: 1, height: size }} />;
}

function Fill() {
  return <FlexWidget style={{ flex: 1 }} />;
}

/** The frame every layout shares: the rounded, clipped gradient, the art behind, the content on top. */
function Frame({ c, v, size, pad, children }: { c: Palette; v: WidgetView; size: Size; pad: [number, number]; children: React.ReactNode }) {
  return (
    <OverlapWidget
      {...OPEN}
      accessibilityLabel={v.a11y}
      style={{
        width: 'match_parent',
        height: 'match_parent',
        borderRadius: WIDGET_RADIUS,
        overflow: 'hidden',
        backgroundGradient: { from: c.from, to: c.to, orientation: 'TL_BR' },
      }}
    >
      <SvgWidget svg={backdropSvg(size.width, size.height, c, { rtl: v.rtl })} style={{ width: 'match_parent', height: 'match_parent' }} />
      <FlexWidget
        style={{
          width: 'match_parent',
          height: 'match_parent',
          flexDirection: 'column',
          paddingVertical: pad[0],
          paddingHorizontal: pad[1],
        }}
      >
        {children}
      </FlexWidget>
    </OverlapWidget>
  );
}

/**
 * "3:45" large and "PM" small, on one baseline: a horizontal LinearLayout lines
 * its text children up on their baselines when they sit at the bottom.
 */
function Clock({ v, c, size, period }: { v: Ok; c: Palette; size: number; period: number }) {
  return (
    <FlexWidget style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
      <Text text={v.clock} style={{ fontSize: size, fontWeight: '300', color: c.text }} />
      {v.period ? (
        <Text text={v.period} style={{ fontSize: period, fontWeight: '600', color: c.soft, marginLeft: Math.round(size / 9) }} />
      ) : null}
    </FlexWidget>
  );
}

// ── Fitting the width ───────────────────────────────────────────────────
// Rough advance widths per dp of font size (Roboto): a digit, the colon, a
// bold letter, a capital of the period. Generous, so an estimate that fits
// fits on the phone.
const DIGIT = 0.58;
const COLON = 0.28;
const LETTER = 0.64;
const CAP = 0.74;

export function clockWidth(v: Ok, size: number, period: number): number {
  const digits = v.clock.replace(/\D/g, '').length;
  const marks = v.clock.length - digits;
  return (digits * DIGIT + marks * COLON) * size + (v.period ? v.period.length * CAP * period + Math.round(size / 9) : 0);
}

export function nameWidth(v: Ok, size: number): number {
  return v.name.length * LETTER * size;
}

/** The largest size from `size` down to `min` whose `width` fits in `room`. */
function fit(size: number, min: number, room: number, width: (s: number) => number): number {
  let s = size;
  while (s > min && width(s) > room) s -= 1;
  return s;
}

function Pill({ text, c, size = 12 }: { text: string; c: Palette; size?: number }) {
  return (
    <FlexWidget style={{ backgroundColor: c.pill, borderRadius: 11, paddingHorizontal: 10, paddingVertical: 4 }}>
      <Text text={text} style={{ fontSize: size, fontWeight: '600', color: c.accent }} />
    </FlexWidget>
  );
}

/** The place with a pin. Only drawn when there is a place (a widget component must not return null). */
function Place({ v, c, size }: { v: Ok; c: Palette; size: number }) {
  return (
    <Row rtl={v.rtl}>
      {[
        <SvgWidget key="pin" svg={pinSvg(size + 1, c.inkHex, 0.72)} style={{ width: size + 1, height: size + 1 }} />,
        <Gap key="gap" size={4} across />,
        <Grow key="name">
          <Text text={v.place} style={{ fontSize: size, color: c.muted, textAlign: v.rtl ? 'right' : 'left', width: 'match_parent' }} />
        </Grow>,
      ]}
    </Row>
  );
}

function Ring({ v, c, size }: { v: Ok; c: Palette; size: number }) {
  return <SvgWidget svg={ringSvg(v.key, size, v.progress, c)} style={{ width: size, height: size }} />;
}

/** The name, and its Arabic under it (English only). */
function Name({ v, c, size, arabic }: { v: Ok; c: Palette; size: number; arabic: number }) {
  const align = v.rtl ? 'right' : 'left';
  return (
    <FlexWidget style={{ width: 'match_parent', flexDirection: 'column', alignItems: v.rtl ? 'flex-end' : 'flex-start' }}>
      <Text text={v.name} style={{ fontSize: size, fontWeight: '700', color: c.text, textAlign: align }} />
      {arabic && v.arabicName ? (
        <Text text={v.arabicName} style={{ fontFamily: AYAH_ARABIC_FONT, fontSize: arabic, color: c.accent, textAlign: align }} />
      ) : null}
    </FlexWidget>
  );
}

function Empty({ c, v, size }: { c: Palette; v: Extract<WidgetView, { state: 'empty' }>; size: Size }) {
  const roomy = size.height >= 150;
  return (
    <Frame c={c} v={v} size={size} pad={[14, 16]}>
      <FlexWidget style={{ flex: 1, width: 'match_parent', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        {roomy ? <SvgWidget svg={pinBadgeSvg(44, c)} style={{ width: 44, height: 44, marginBottom: 10 }} /> : null}
        <Text text={v.heading} lines={3} style={{ fontSize: 14.5, fontWeight: '600', color: c.text, textAlign: 'center', width: 'match_parent' }} />
        <Gap size={10} />
        <Pill text={v.hint} c={c} size={11.5} />
      </FlexWidget>
    </Frame>
  );
}

/**
 * How tall Android sets a line of text, per dp of font size, with the font's
 * padding: the system font (Roboto, about 1.33) and AlQalamQuran (1.74, its
 * hhea ascent + descent; no padding beyond them). The layouts below add these
 * up to pick the richest plan that fits, so nothing is ever cut off.
 */
const TEXT = 1.34;
const ARABIC = 1.74;
/** The countdown pill: 4 dp above and below its text. */
const pillHeight = (size: number) => size * TEXT + 8;

interface SmallPlan {
  pad: [number, number];
  ring: number;
  name: number;
  /** The Arabic name's size (0 = left out). */
  arabic: number;
  clock: number;
  period: number;
  gap: number;
  /** The countdown as a pill (else a plain gold line). */
  pill: boolean;
  place: boolean;
}

/** Richest first. */
const SMALL_PLANS: SmallPlan[] = [
  { pad: [16, 16], ring: 44, name: 24, arabic: 17, clock: 38, period: 14, gap: 8, pill: true, place: true },
  { pad: [15, 16], ring: 42, name: 22, arabic: 0, clock: 34, period: 13, gap: 8, pill: true, place: true },
  { pad: [14, 15], ring: 38, name: 21, arabic: 0, clock: 32, period: 12, gap: 6, pill: true, place: false },
  { pad: [10, 12], ring: 30, name: 17, arabic: 0, clock: 24, period: 10, gap: 2, pill: false, place: false },
];

export function smallPlan(size: Size, hasArabic: boolean): SmallPlan & { ringShown: boolean } {
  const ringShown = size.width >= 140;
  const need = (p: SmallPlan) =>
    2 * p.pad[0] +
    (ringShown ? Math.max(p.ring, 10.5 * TEXT) : 9.5 * TEXT) +
    p.name * TEXT +
    (p.arabic && hasArabic ? p.arabic * ARABIC : 0) +
    p.gap / 2 +
    p.clock * TEXT +
    p.gap +
    (p.pill ? pillHeight(12) : 11.5 * TEXT) +
    (p.place ? p.gap + 11.5 * TEXT : 0);
  const plan = SMALL_PLANS.find((p) => need(p) <= size.height) ?? SMALL_PLANS[SMALL_PLANS.length - 1];
  return { ...plan, ringShown };
}

function Small({ c, v, size }: { c: Palette; v: Ok; size: Size }) {
  const plan = smallPlan(size, !!v.arabicName);
  const room = size.width - 2 * plan.pad[1];
  const p = {
    ...plan,
    name: fit(plan.name, 14, room, (s) => nameWidth(v, s)),
    clock: fit(plan.clock, 18, room, (s) => clockWidth(v, s, plan.period)),
  };
  const startRow = v.rtl ? 'flex-end' : 'flex-start';
  return (
    <Frame c={c} v={v} size={size} pad={p.pad}>
      <Row rtl={v.rtl}>
        {[
          <Grow key="label">
            <Label text={v.heading} c={c} rtl={v.rtl} tight={!p.ringShown} />
          </Grow>,
          p.ringShown ? <Ring key="ring" v={v} c={c} size={p.ring} /> : null,
        ]}
      </Row>
      <Fill />
      <Name v={v} c={c} size={p.name} arabic={p.arabic} />
      <Gap size={p.gap / 2} />
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', justifyContent: startRow }}>
        <Clock v={v} c={c} size={p.clock} period={p.period} />
      </FlexWidget>
      <Gap size={p.gap} />
      {p.pill ? (
        <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', justifyContent: startRow }}>
          <Pill text={v.countdown} c={c} />
        </FlexWidget>
      ) : (
        <Text text={v.countdown} style={{ fontSize: 11.5, fontWeight: '600', color: c.accent, textAlign: v.rtl ? 'right' : 'left', width: 'match_parent' }} />
      )}
      {p.place && v.place ? <Gap size={p.gap} /> : null}
      {p.place && v.place ? <Place v={v} c={c} size={11.5} /> : null}
    </Frame>
  );
}

interface MediumPlan {
  pad: [number, number];
  /** The label · place and countdown pill row on top. */
  header: boolean;
  ring: number;
  name: number;
  arabic: number;
  clock: number;
  period: number;
  /** The countdown under the clock (when there is no header to carry it). */
  under: boolean;
  /** Each tile's glyph, padding and type. */
  icons: boolean;
  tilePad: number;
  tileName: number;
  tileTime: number;
}

const MEDIUM_PLANS: MediumPlan[] = [
  { pad: [16, 17], header: true, ring: 58, name: 26, arabic: 17, clock: 42, period: 14, under: false, icons: true, tilePad: 9, tileName: 11.5, tileTime: 14.5 },
  { pad: [14, 16], header: true, ring: 46, name: 22, arabic: 0, clock: 34, period: 12, under: false, icons: false, tilePad: 7, tileName: 11, tileTime: 14 },
  { pad: [11, 14], header: false, ring: 38, name: 18, arabic: 0, clock: 26, period: 11, under: true, icons: false, tilePad: 5, tileName: 10.5, tileTime: 13 },
  { pad: [8, 12], header: false, ring: 30, name: 16, arabic: 0, clock: 22, period: 10, under: true, icons: false, tilePad: 4, tileName: 10, tileTime: 12.5 },
];

const GLYPH = 18;

export function mediumPlan(size: Size, hasArabic: boolean): MediumPlan {
  const need = (p: MediumPlan) =>
    2 * p.pad[0] +
    (p.header ? pillHeight(12) + 8 : 0) +
    Math.max(p.ring, p.name * TEXT + (p.arabic && hasArabic ? p.arabic * ARABIC : 0), p.clock * TEXT + (p.under ? 11 * TEXT : 0)) +
    6 +
    2 * p.tilePad + (p.icons ? GLYPH + 5 : 0) + p.tileName * TEXT + 1 + p.tileTime * TEXT;
  const plan = MEDIUM_PLANS.find((p) => need(p) <= size.height) ?? MEDIUM_PLANS[MEDIUM_PLANS.length - 1];
  // Narrower than a 4-wide widget: smaller tile names, so "Maghrib" still fits its tile (heroFit sizes the row above).
  return size.width >= 300 ? plan : { ...plan, tileName: Math.min(plan.tileName, 9.5) };
}

function Tile({ cell, c, p, first }: { cell: WidgetCell; c: Palette; p: MediumPlan; first: boolean }) {
  const ink = cell.isNext ? c.onGold : cell.passed ? c.faint : c.text;
  const sub = cell.isNext ? c.onGold : cell.passed ? c.faint : c.muted;
  return (
    <FlexWidget
      style={{
        flex: 1,
        flexDirection: 'column',
        alignItems: 'center',
        paddingVertical: p.tilePad,
        marginLeft: first ? 0 : 5,
        borderRadius: 14,
        backgroundColor: cell.isNext ? c.gold : c.tile,
      }}
    >
      {p.icons ? (
        <SvgWidget
          svg={glyphSvg(cell.key, GLYPH, cell.isNext ? c.onGold : c.inkHex, cell.isNext ? 1 : cell.passed ? 0.45 : 0.8)}
          style={{ width: GLYPH, height: GLYPH, marginBottom: 5 }}
        />
      ) : null}
      <Text text={cell.name} style={{ fontSize: p.tileName, fontWeight: cell.isNext ? '700' : '500', color: sub }} />
      <Text text={cell.time} style={{ fontSize: p.tileTime, fontWeight: cell.isNext ? '700' : '500', color: ink, marginTop: 1 }} />
    </FlexWidget>
  );
}

/**
 * The hero row's sizes for a widget `width` wide: the plan's, stepped down
 * (the clock first, then the ring, then the name; the ring goes last of all)
 * until ring, name and clock fit side by side.
 */
export function heroFit(v: Ok, p: MediumPlan, width: number): { ring: number; name: number; clock: number } {
  const room = width - 2 * p.pad[1];
  let { ring, name, clock } = p;
  const time = () => Math.max(clockWidth(v, clock, p.period), p.under ? v.countdown.length * 0.56 * 11 : 0);
  const used = () => (ring ? ring + (ring >= 46 ? 14 : 10) : 0) + nameWidth(v, name) + 12 + time();
  const steps: (() => boolean)[] = [
    () => (clock > 30 ? ((clock -= 2), true) : false),
    () => (ring > 40 ? ((ring -= 6), true) : false),
    () => (name > 18 ? ((name -= 1), true) : false),
    () => (ring ? ((ring = 0), true) : false),
    () => (clock > 22 ? ((clock -= 2), true) : false),
    () => (name > 14 ? ((name -= 1), true) : false),
  ];
  for (const step of steps) {
    while (used() > room && step()) {
      /* keep stepping */
    }
  }
  return { ring, name, clock };
}

function Medium({ c, v, size }: { c: Palette; v: Ok; size: Size }) {
  const plan = mediumPlan(size, !!v.arabicName);
  const p = { ...plan, ...heroFit(v, plan, size.width) };
  const align = v.rtl ? 'right' : 'left';
  const header = p.header ? (
    <Row rtl={v.rtl}>
      {[
        <Grow key="label">
          <Label text={v.place && size.width >= 320 ? `${v.heading} · ${v.place}` : v.heading} c={c} rtl={v.rtl} />
        </Grow>,
        <Gap key="gap" size={8} across />,
        <Pill key="pill" text={v.countdown} c={c} />,
      ]}
    </Row>
  ) : null;
  const time = p.under ? (
    <FlexWidget key="time" style={{ flexDirection: 'column', alignItems: v.rtl ? 'flex-start' : 'flex-end' }}>
      <Clock v={v} c={c} size={p.clock} period={p.period} />
      <Text text={v.countdown} style={{ fontSize: 11, fontWeight: '600', color: c.accent }} />
    </FlexWidget>
  ) : (
    <Clock key="time" v={v} c={c} size={p.clock} period={p.period} />
  );
  return (
    <Frame c={c} v={v} size={size} pad={p.pad}>
      {header}
      {header ? <Fill /> : null}
      <Row rtl={v.rtl}>
        {[
          p.ring ? <Ring key="ring" v={v} c={c} size={p.ring} /> : null,
          p.ring ? <Gap key="g1" size={p.ring >= 46 ? 14 : 10} across /> : null,
          <FlexWidget key="name" style={{ flex: 1, flexDirection: 'column', alignItems: v.rtl ? 'flex-end' : 'flex-start' }}>
            <Text text={v.name} style={{ fontSize: p.name, fontWeight: '700', color: c.text, textAlign: align }} />
            {p.arabic && v.arabicName ? (
              <Text text={v.arabicName} style={{ fontFamily: AYAH_ARABIC_FONT, fontSize: p.arabic, color: c.accent, textAlign: align }} />
            ) : null}
          </FlexWidget>,
          time,
        ]}
      </Row>
      <Fill />
      <FlexWidget style={{ flexDirection: 'row', width: 'match_parent' }}>
        {v.cells.map((cell, i) => (
          <Tile key={cell.key} cell={cell} c={c} p={p} first={i === 0} />
        ))}
      </FlexWidget>
    </Frame>
  );
}

export function PrayerWidget({ c, v, width, height }: { c: Palette; v: WidgetView; width: number; height: number }) {
  const size = { width, height };
  if (v.state === 'empty') return <Empty c={c} v={v} size={size} />;
  return width >= MEDIUM_MIN_WIDTH ? <Medium c={c} v={v} size={size} /> : <Small c={c} v={v} size={size} />;
}

/** The Prayer widget at `now` for a widget of `info`'s size (dp), light and dark. */
export function renderPrayerWidget(data: WidgetData | null, now: number, info: { width: number; height: number }) {
  const v = widgetView(data, now);
  return {
    light: <PrayerWidget c={LIGHT} v={v} width={info.width} height={info.height} />,
    dark: <PrayerWidget c={DARK} v={v} width={info.width} height={info.height} />,
  };
}
