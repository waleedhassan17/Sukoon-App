/**
 * One line of the Indo-Pak Mushaf, set like the printed page: every word in AlQalamQuran at
 * the page's one font size, the line justified to both margins, stop signs between the words
 * and the ayah number in its ornament, with the ayah-end sign above it.
 *
 * Android clips a Text's ink at the edges of its box, and in AlQalamQuran a lot of ink lies
 * outside the glyph advance: every stop sign draws 0.1–0.5 em to the left of where it
 * attaches, and some words reach past their own edges. So:
 * - each word is its own Text that takes its share of the line's spare width inside its box,
 *   centred in it, so the gap on either side is part of the box. Words whose ink reaches
 *   further carry invisible padding (assets/mushaf/metrics.json `pads`); the first and last
 *   word of a line carry padding that sits outside the line.
 * - a sign or an ayah number is a box the size of its ink (measured from the font by
 *   tools/build-quran-metrics.py); its Text is wide and placed so the ink falls inside.
 * Tall stacks of marks reach 1.62 em above the baseline, past the font's 1.24 em ascent, so
 * every Text has room above (and below) that its negative margins take back out of the line.
 * Every size here is computed, so no Text follows the phone's font-size setting on its own
 * (allowFontScaling={false}): at Android's "Large" the words would outgrow their line.
 */
import React from 'react';
import { Text, View, type TextStyle } from 'react-native';
import type { QuranToken } from '@/lib/indoPak';
import { SIGN_CHARS, urduDigits } from '@/lib/indoPak';
import { quranBoldWeight } from '@/lib/quranBold';
import metricsJson from '@/assets/mushaf/metrics.json';

interface Metrics {
  gap: number; signPad: number; signScale: number; marker: number; space: number; dot: number;
  edgeRight: number; edgeLeft: number;
  signs: Record<string, [number, number, number, number, number]>;
  /** Signs whose glyph has a stray contour beside the letter: drawn clipped to the letter. */
  clip: string[];
  pads: Record<string, [number, number]>;
  pages: Record<string, number[]>;
  floor: Record<string, number>;
}
const M = metricsJson as unknown as Metrics;

export const QURAN_FONT = 'AlQalamQuran';
/** AlQalamQuran's line box (head yMax − yMin) and the room each line gets, in em. */
export const ASCENT = 1.239;
const LINE_EM = 1.721;
export const ROW_EM = 1.8;
/** Room above and below every Text for marks that reach past the font's ascent/descent. */
const ROOM_TOP = 0.42;
const ROOM_BOTTOM = 0.16;
/** The ayah ornament (U+06DD) is drawn this much larger than the text, its centre this high. */
export const ORNAMENT = 1.4;
const ORNAMENT_CENTRE = 0.3;
const ORNAMENT_INK_MID = 0.206; // U+06DD ink centre above its baseline (em of its size)
const DIGIT_INK_MID = 0.23; // Urdu digits' ink centre above the baseline
const STACK_GAP = 0.05; // between signs written together, stacked
const SIGN_SET = new Set(SIGN_CHARS);
/** Room kept around a clipped sign's letter (the stray contour is 0.18 em away). */
const CLIP_MARGIN = 0.03;
const CLIPPED = new Set(M.clip || []);
/** Keep 2% of the width spare, so a line never needs more room than the page has. */
const FIT = 0.98;

/**
 * The font size for a Mushaf page: its widest line (at the least gap) fills the width. Pages
 * whose lines are all narrower than the layout's median use the median, so most pages share
 * one size; no page is taller than its lines allow (`rows` lines of text in `height`).
 */
export function mushafFontSize(lines: number, page: number, width: number, height: number, rows = lines): number {
  const key = String(lines);
  const widest = Math.max(M.pages[key]?.[page - 1] || M.floor[key], M.floor[key]);
  const byWidth = (width * FIT) / widest;
  const byHeight = height / (rows * ROW_EM);
  return Math.max(8, Math.min(byWidth, byHeight));
}

/** The opening pages' text is set larger than the rest, as in print, with this gap between lines (em). */
const OPENING_SCALE = 1.5;
export const OPENING_GAP = 0.3;

/**
 * Al-Fatiha and the opening of Al-Baqarah (pages 1 and 2): fewer, shorter lines, set larger in
 * a narrower block in the middle of the frame, as printed. Returns the size and the block's
 * width; `rows` is the number of lines the block must hold in `height`.
 */
export function openingPageSize(
  lines: number,
  page: number,
  width: number,
  height: number,
  rows: number,
): { fontSize: number; width: number } {
  const key = String(lines);
  const widest = M.pages[key]?.[page - 1] || M.floor[key];
  const standard = (width * FIT) / M.floor[key];
  const byHeight = height / (rows * (LINE_EM + OPENING_GAP));
  const fs = Math.max(8, Math.min(standard * OPENING_SCALE, (width * FIT) / widest, byHeight));
  return { fontSize: fs, width: Math.min(width, (widest * fs) / FIT) };
}

type Unit =
  | { kind: 'word'; text: string }
  | { kind: 'sign'; text: string }
  | { kind: 'ayah'; n: number; sign?: string };

/** Tokens → what is drawn: a sign just before an ayah number goes above its ornament. */
export function lineUnits(tokens: QuranToken[]): Unit[] {
  const out: Unit[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const next = tokens[i + 1];
    if (t.kind === 'sign' && next?.kind === 'ayah') {
      out.push({ kind: 'ayah', n: next.n, sign: t.text });
      i++;
    } else if (t.kind === 'ayah') {
      out.push({ kind: 'ayah', n: t.n });
    } else {
      out.push({ kind: t.kind, text: t.text });
    }
  }
  return out;
}

/** One sign character written on a space, as measured: [advance, ink left, right, bottom, top] in em. */
function signMetrics(ch: string): [number, number, number, number, number] {
  return M.signs[ch] || [M.space, -0.6, 0.45, 0.4, 0.9];
}

/** Signs written together (ۛۚ) are stacked, so a group is as wide as its widest sign. */
export function signInkWidth(text: string): number {
  let w = 0;
  for (const ch of text) {
    const [, x0, x1] = signMetrics(ch);
    w = Math.max(w, x1 - x0);
  }
  return M.signScale * w + 2 * M.signPad;
}

/**
 * Invisible ink for padding. Fabric on Android reads `transparent` (colour 0) as "no colour"
 * and draws the text in its parent's colour, so the colour must be non-zero with no alpha.
 */
export const INVISIBLE = '#FFFFFF00';

type Align = 'right' | 'center' | 'left';

interface LineProps {
  tokens: QuranToken[];
  fontSize: number;
  /** A short line set in the middle (a surah's last line, Al-Fatiha's first). */
  centred?: boolean;
  color: string;
  markerColor: string;
  /**
   * The printed Mushaf's heavy strokes, words, signs and ayah numbers alike. AlQalamQuran has
   * one weight, so Android draws it emboldened (lib/quranBold): the outlines thicken by about
   * 1/24 of the size and no advance changes, so the page's measured widths still hold.
   */
  bold?: boolean;
}

export default function QuranLine({ tokens, fontSize: fs, centred, color, markerColor, bold }: LineProps) {
  const units = lineUnits(tokens);
  const edgeR = M.edgeRight * M.space * fs;
  const edgeL = M.edgeLeft * M.dot * fs;
  const text: TextStyle = {
    fontFamily: QURAN_FONT,
    fontSize: fs,
    color,
    fontWeight: bold ? quranBoldWeight() : undefined,
    writingDirection: 'rtl',
    paddingTop: ROOM_TOP * fs,
    paddingBottom: ROOM_BOTTOM * fs,
    marginTop: -ROOM_TOP * fs,
    marginBottom: -ROOM_BOTTOM * fs,
  };
  const halfGap = (M.gap * fs) / 2;

  return (
    <View
      style={{
        flexDirection: 'row-reverse',
        direction: 'ltr',
        alignSelf: 'stretch',
        alignItems: 'stretch',
        justifyContent: 'center',
        height: LINE_EM * fs,
        marginRight: -edgeR,
        marginLeft: -edgeL,
      }}
    >
      {units.map((u, i) => {
        const first = i === 0;
        const last = i === units.length - 1;
        const align: Align = centred ? 'center' : first && !last ? 'right' : last && !first ? 'left' : 'center';
        // Justified: the spare width goes into the boxes, half a share at each end of the line.
        // Centred: no spare width, the least gap around each box.
        const grow = centred ? 0 : first || last ? (units.length === 1 ? 1 : 0.5) : 1;
        const gapStyle = centred ? { marginHorizontal: halfGap } : null;
        const key = `${i}-${u.kind}`;

        if (u.kind === 'word') {
          const [padR, padL] = M.pads[u.text] || [0, 0];
          const right = ' '.repeat(first ? M.edgeRight : padR);
          const left = '.'.repeat(last ? M.edgeLeft : padL);
          return (
            <Text
              key={key}
              numberOfLines={1}
              allowFontScaling={false}
              style={[text, gapStyle, { flexGrow: grow, flexShrink: 0, textAlign: align }]}
            >
              {right}
              {u.text}
              {left ? <Text style={{ color: INVISIBLE }}>{left}</Text> : null}
            </Text>
          );
        }

        // Signs and ayah numbers: a box the size of the ink, inside a flex item that takes the
        // spare width; the box sits at the item's centre, or at its outer edge on a line's ends.
        const inner = u.kind === 'sign' ? signInkWidth(u.text) * fs : Math.max(M.marker, u.sign ? signInkWidth(u.sign) : 0) * fs;
        const outer = inner + (first ? edgeR : 0) + (last ? edgeL : 0);
        const place =
          align === 'right' ? { right: edgeR } : align === 'left' ? { left: edgeL } : { left: '50%' as const, marginLeft: -inner / 2 };
        return (
          <View key={key} style={[gapStyle, { flexGrow: grow, flexShrink: 0, flexBasis: outer, width: outer }]}>
            <View style={[{ position: 'absolute', top: 0, bottom: 0, width: inner }, place]}>
              {u.kind === 'sign' ? (
                <Sign text={u.text} fs={fs} style={text} lift={0} />
              ) : (
                <>
                  <AyahOrnament n={u.n} fs={fs} color={markerColor} bold={bold} />
                  {u.sign ? <Sign text={u.sign} fs={fs} style={text} lift={1} /> : null}
                </>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/**
 * A stop sign, or signs written together, centred on its box. AlQalamQuran draws signs as
 * marks the size of a haraka, so each is drawn larger (metrics `signScale`) and written on a
 * space; its Text is wide enough for the ink and placed so the ink's middle is the box's. The
 * font would draw signs written together on top of each other, so they are stacked: the last
 * at a sign's usual height, each earlier one above it, as quran.com's font for this text sets
 * them. lift=1: the whole group above an ayah ornament. Heights below are in em of the text.
 */
export function Sign({
  text,
  fs,
  style,
  lift,
  centre = '50%',
}: {
  text: string;
  fs: number;
  style: TextStyle;
  lift: 0 | 1;
  /** Where the ink's middle goes from the box's left edge (the box's middle by default). */
  centre?: number | `${number}%`;
}) {
  const k = M.signScale;
  const ss = fs * k; // the signs' font size
  // A mark written on a sign (ؔ on the قف of 12:108) goes above it, as printed: the stack is
  // drawn the first on top.
  const chars: string[] = [];
  for (const ch of text) {
    if (chars.length && !SIGN_SET.has(ch.codePointAt(0)!)) chars.splice(chars.length - 1, 0, ch);
    else chars.push(ch);
  }
  // Above an ornament: the lowest sign's ink starts just over the ornament's top.
  const ornamentTop = ORNAMENT_CENTRE + (ORNAMENT * 0.454) / 2 + STACK_GAP;
  let floor = lift ? ornamentTop : -Infinity; // the next sign's ink must start above this
  const placed: { ch: string; base: number }[] = []; // base: sign baseline above the words'
  for (let i = chars.length - 1; i >= 0; i--) {
    const [, , , bottom, top] = signMetrics(chars[i]);
    // Unstacked, a scaled sign keeps its ink's middle where the font puts it.
    const natural = ((bottom + top) / 2) * (1 - k);
    const base = Math.max(natural, floor - bottom * k);
    placed.unshift({ ch: chars[i], base });
    floor = base + top * k + STACK_GAP;
  }
  return (
    <>
      {placed.map(({ ch, base }, i) => {
        const [adv, x0, x1, bottom, top] = signMetrics(ch);
        const wide = Math.max(adv - 2 * x0, 2 * x1 - adv, adv) + 0.4;
        const inkMid = (wide - adv) / 2 + (x0 + x1) / 2; // em of the sign, from the Text's left
        const baseline = (ASCENT - base) * fs; // the sign's baseline: the words', raised by base
        const glyph = (place: TextStyle) => (
          <Text
            key={i}
            numberOfLines={1}
            allowFontScaling={false}
            style={[
              style,
              {
                fontSize: ss,
                paddingTop: ROOM_TOP * ss,
                paddingBottom: ROOM_BOTTOM * ss,
                marginTop: -ROOM_TOP * ss,
                marginBottom: -ROOM_BOTTOM * ss,
                position: 'absolute',
                width: wide * ss,
                textAlign: 'center',
              },
              place,
            ]}
          >
            {' ' + ch}
          </Text>
        );
        if (!CLIPPED.has(ch)) {
          return glyph({ top: baseline - ASCENT * ss, left: centre, marginLeft: -inkMid * ss });
        }
        // Only the letter's ink (and a margin) shows; the ink is centred on `centre`.
        const halfW = (x1 - x0) / 2 + CLIP_MARGIN;
        return (
          <View
            key={i}
            style={{
              position: 'absolute',
              overflow: 'hidden',
              left: centre,
              marginLeft: -halfW * ss,
              width: 2 * halfW * ss,
              top: baseline - (top + CLIP_MARGIN) * ss,
              height: (top - bottom + 2 * CLIP_MARGIN) * ss,
            }}
          >
            {glyph({ top: (top + CLIP_MARGIN - ASCENT) * ss, left: (halfW - inkMid) * ss })}
          </View>
        );
      })}
    </>
  );
}

/** The ayah number: AlQalamQuran's ayah ornament with the Urdu digits set inside it. */
export function AyahOrnament({
  n,
  fs,
  color,
  centre = '50%',
  bold,
}: {
  n: number;
  fs: number;
  color: string;
  centre?: number | `${number}%`;
  bold?: boolean;
}) {
  const digits = urduDigits(n);
  const os = ORNAMENT * fs;
  const ds = fs * (digits.length === 1 ? 0.7 : digits.length === 2 ? 0.62 : 0.52);
  const baseline = ASCENT * fs; // the words' baseline, from the top of the line
  const oBase = baseline - ORNAMENT_CENTRE * fs + ORNAMENT_INK_MID * os;
  const dBase = baseline - ORNAMENT_CENTRE * fs + DIGIT_INK_MID * ds;
  const wide = 3 * fs;
  const common: TextStyle = {
    position: 'absolute',
    left: centre,
    marginLeft: -wide / 2,
    width: wide,
    textAlign: 'center',
    fontFamily: QURAN_FONT,
    fontWeight: bold ? quranBoldWeight() : undefined,
    color,
  };
  return (
    <>
      <Text numberOfLines={1} allowFontScaling={false} style={[common, { fontSize: os, top: oBase - ASCENT * os }]}>
        {'\u06DD'}
      </Text>
      <Text numberOfLines={1} allowFontScaling={false} style={[common, { fontSize: ds, top: dBase - ASCENT * ds }]}>
        {digits}
      </Text>
    </>
  );
}
