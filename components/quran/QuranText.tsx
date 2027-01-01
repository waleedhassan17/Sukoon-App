/**
 * Indo-Pak Quran text that flows and wraps like a paragraph (the Surah reader, verse cards),
 * drawn in AlQalamQuran at any size.
 *
 * The words are ordinary text. Stop signs and the ayah number are not: in AlQalamQuran a sign
 * is a zero-width mark whose ink lies 0.1–0.5 em to the left of where it attaches, so in text
 * Android draws it on the next word, or clips it at the end of a line. Each sign is therefore a
 * box inside the text the size of its ink (the same Sign and AyahOrnament the Mushaf pages
 * use), joined to the word before it by a no-break space so it never starts a line. A sign
 * written just before the ayah number sits above the ornament, as printed.
 */
import React from 'react';
import { PixelRatio, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { tokenizeIndoPak, type QuranToken } from '@/lib/indoPak';
import { splitWordSet } from '@/lib/mushafService';
import { quranBoldStyle, quranBoldWeight } from '@/lib/quranBold';
import { ASCENT, AyahOrnament, lineUnits, QURAN_FONT, Sign, signInkWidth } from '@/components/quran/QuranLine';
import metricsJson from '@/assets/mushaf/metrics.json';

const M = metricsJson as unknown as { marker: number; space: number };

/**
 * U+00A0: AlQalamQuran draws it as nothing, with no width, and no line may break on either
 * side of it, so it keeps a sign or an ayah number on its word's line.
 */
const GLUE = '\u00A0';

/**
 * A word written in pieces (ذٰ لِكَ, ضَآ لًّا) keeps the space between them, as the Mushaf pages
 * draw it, with U+2060 WORD JOINER after it: nothing is drawn for it, and no line may break
 * on either side of it, so the word never splits across two lines.
 */
const IN_WORD = ' \u2060';

/**
 * U+2060 WORD JOINER, after a box that ends the text, so a box is never a Text's last
 * character: React Native (TextLayoutManager) places a last-character box of a right-to-left
 * paragraph as if its line were right-aligned, so in a centred Text (a closing card, a share
 * card) the verse's final sign was drawn over a word in the middle of the line. Nothing is
 * drawn for it and no line may break on either side of it.
 */
const END = '\u2060';

const tokenCache = new Map<string, QuranToken[]>();

/**
 * An ayah's tokens, words written in pieces kept whole (as on the Mushaf pages); kept so a
 * re-render (the playing ayah moving on) does not tokenize again.
 */
export function quranTokens(text: string): QuranToken[] {
  let tokens = tokenCache.get(text);
  if (!tokens) {
    if (tokenCache.size > 3000) tokenCache.clear();
    tokens = tokenizeIndoPak(text, splitWordSet());
    tokenCache.set(text, tokens);
  }
  return tokens;
}

interface InlineOptions {
  fontSize: number;
  color: string;
  markerColor: string;
  /** Draw this ayah number in its ornament at the end. */
  ayah?: number;
  keyPrefix?: string;
  /** A background behind the boxes too, matching the Text's own (`lineHeight` = the Text's). */
  highlight?: { color: string; lineHeight: number };
  /**
   * Spaces between words: 1, or 2 on a share card, where AlQalamQuran's narrow space (0.1 em)
   * runs the words together at its size. A word written in pieces keeps its one.
   */
  space?: number;
  /**
   * The print's heavy strokes for the boxes too (the playing ayah, a quote in bold): the signs
   * and the ayah number's ornament drawn emboldened like the words around them (lib/quranBold).
   */
  bold?: boolean;
}

/** AlQalamQuran's ascent + descent, in em: the line box before line height adds leading. */
const LINE_EM = 1.721;

/**
 * A box in the text, its bottom on the baseline, with a space's width before it (on its right):
 * the ink is drawn centred on the box's left `width`. A highlight
 * fills the box's share of the line box, as a span's background fills the words': Android adds
 * half the leading above the font's ascent (rounded up) and half below its descent.
 */
function Box({
  width,
  fs,
  space,
  highlight,
  children,
}: {
  width: number;
  fs: number;
  space: number;
  highlight?: InlineOptions['highlight'];
  children: React.ReactNode;
}) {
  const gap = M.space * fs * space;
  return (
    <View style={{ width: width + gap, height: ASCENT * fs }}>
      {highlight ? (
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: -Math.ceil((highlight.lineHeight - LINE_EM * fs) / 2),
            height: highlight.lineHeight,
            backgroundColor: highlight.color,
          }}
        />
      ) : null}
      {children}
    </View>
  );
}

/**
 * The children of a Text for one ayah: strings of words, with the signs and the ayah number as
 * boxes between them. Put them in a Text styled with AlQalamQuran at `fontSize`.
 */
export function quranInline(tokens: QuranToken[], o: InlineOptions): React.ReactNode[] {
  const fs = o.fontSize;
  const all: QuranToken[] = o.ayah ? [...tokens, { kind: 'ayah', n: o.ayah, text: '' }] : tokens;
  const units = lineUnits(all);
  const out: React.ReactNode[] = [];
  const signStyle: TextStyle = {
    fontFamily: QURAN_FONT,
    color: o.color,
    writingDirection: 'rtl',
    fontWeight: o.bold ? quranBoldWeight() : undefined,
  };
  const space = Math.max(1, Math.round(o.space ?? 1));
  const between = ' '.repeat(space);
  let words = '';
  units.forEach((u, i) => {
    if (u.kind === 'word') {
      words += (i ? between : '') + u.text.replace(/ /g, IN_WORD);
      return;
    }
    words += i ? GLUE : '';
    out.push(words);
    words = '';
    const key = `${o.keyPrefix || ''}${i}`;
    if (u.kind === 'sign') {
      out.push(
        <Box key={key} width={signInkWidth(u.text) * fs} fs={fs} space={space} highlight={o.highlight}>
          <Sign text={u.text} fs={fs} style={signStyle} lift={0} centre={(signInkWidth(u.text) * fs) / 2} />
        </Box>,
      );
    } else {
      const w = Math.max(M.marker, u.sign ? signInkWidth(u.sign) : 0) * fs;
      out.push(
        <Box key={key} width={w} fs={fs} space={space} highlight={o.highlight}>
          <AyahOrnament n={u.n} fs={fs} color={o.markerColor} centre={w / 2} bold={o.bold} />
          {u.sign ? <Sign text={u.sign} fs={fs} style={signStyle} lift={1} centre={w / 2} /> : null}
        </Box>,
      );
    }
  });
  out.push(words || END);
  return out;
}

interface Props {
  /** One ayah (or a run of words) of Indo-Pak text, as lib/mushafService tokensText gives it. */
  text: string;
  fontSize: number;
  lineHeight: number;
  color: string;
  markerColor: string;
  ayah?: number;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  /** In the print's heavy strokes, words, signs and ayah number alike (lib/quranBold). */
  bold?: boolean;
}

/**
 * The phone's font-size setting, applied here rather than by Android: the boxes for signs and
 * ayah numbers are sized from the font size, so the Text must not scale behind their back.
 */
export function quranFontScale(): number {
  return PixelRatio.getFontScale() || 1;
}

/**
 * The Text takes its parent's full width; its textAlign places the words. Fabric lays a Text
 * out a second time, at its rounded frame width, to place the boxes. A Text that had shrunk to
 * its words (in a centring parent) can come out a fraction of a pixel short, and its last box,
 * a stop sign ending the verse, then drops alone onto a line below.
 */
export default function QuranText({ text, fontSize: size, lineHeight: line, color, markerColor, ayah, style, numberOfLines, bold }: Props) {
  const scale = quranFontScale();
  const fontSize = size * scale;
  const lineHeight = line * scale;
  return (
    <Text
      numberOfLines={numberOfLines}
      allowFontScaling={false}
      style={[
        { fontFamily: QURAN_FONT, color, textAlign: 'right', writingDirection: 'rtl', alignSelf: 'stretch' },
        style,
        // The size the boxes are drawn for always wins over a style's.
        { fontFamily: QURAN_FONT, fontSize, lineHeight },
        bold && quranBoldStyle(),
      ]}
    >
      {quranInline(quranTokens(text), { fontSize, color, markerColor, ayah, bold })}
    </Text>
  );
}
