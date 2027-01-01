/**
 * Indo-Pak Quran text (quran.com / QUL `text_indopak`, the text of the bundled 15- and
 * 16-line Mushaf layouts) prepared for AlQalamQuran, the font the app draws it in.
 *
 * The text was encoded for "AlQuran IndoPak by QuranWBW", an Al Qalam derivative adjusted
 * for it. In stock AlQalamQuran on Android, drawn as-is, it collided and lost marks:
 * - Formatting characters inside words (U+200B ×4,734, U+FEFF, U+200F, U+2002/2003) are not
 *   in the font, so Android drew them in a fallback font. That split the word into two
 *   shaping runs and left marks behind (the tanween of لَحَقّ ٌ, the iqlab meem of مُحِيۡطٌ​ۢ).
 *   They carry no meaning here and are removed.
 * - Stop signs are zero-width marks whose ink lies 0.1–0.5 em to the left of where they
 *   attach. After a space, Android drew them on the next word; at the end of a text, outside
 *   the text's box, where they were clipped. They become `sign` tokens with a box of their own.
 * - Ayah numbers used U+0660–0669, which are empty glyphs in AlQalamQuran, so the numbers
 *   were invisible. The font draws the Pakistani ayah-end ornament for U+06DD followed by
 *   Urdu digits (U+06F0–06F9), with the number inside it.
 * - Jazm is U+06E1, which AlQalamQuran draws as a small circle. The font's Pakistani jazm,
 *   the open curl over the ل of تِلۡكَ, is U+0652.
 *
 * No imports: safe in tests, build scripts and the widget task.
 */

export type QuranToken =
  | { kind: 'word'; text: string }
  | { kind: 'sign'; text: string }
  | { kind: 'ayah'; n: number; text: string };

/** Formatting characters in the source text: no meaning, and no glyph in AlQalamQuran. */
export const FORMATTING_CHARS = [0x200b, 0x200f, 0x2002, 0x2003, 0xfeff];
const FORMATTING = /[\u200B\u200F\u2002\u2003\uFEFF]/g;

/**
 * Signs printed between words: the stop (waqf) signs, the rukūʿ sign, the small circle that
 * marks an ayah end in other counts, the hizb and sajdah signs.
 *   U+0615 ؕ (ط) · U+06D6 ۖ (صلے) · U+06D7 ۗ (قلے) · U+06D8 ۘ (م) · U+06D9 ۙ (لا) ·
 *   U+06DA ۚ (ج) · U+06DB ۛ (∴ muʿānaqah) · U+06DE ۞ (hizb quarter) · U+06E9 ۩ (sajdah) ·
 *   QuranWBW private-use signs, drawn by AlQalamQuran with the same glyphs:
 *   U+E01A ز · U+E01B ص · U+E01C ق · U+E01E قف · U+E01F وقفة · U+E021 small circle ·
 *   U+E022 ع (rukūʿ)
 */
export const SIGN_CHARS = [
  0x0615, 0x06d6, 0x06d7, 0x06d8, 0x06d9, 0x06da, 0x06db, 0x06de, 0x06e9,
  0xe01a, 0xe01b, 0xe01c, 0xe01e, 0xe01f, 0xe021, 0xe022,
];
const SIGN = new Set(SIGN_CHARS);

/** Combining marks that belong to a letter (harakat, tanween, small letters, iqlab…). */
const LETTER_MARK = /[\u0614\u064B-\u0657\u0670\u06DC\u06DF\u06E1\u06E2\u06E4\u06E6\u06E8\u06EB\u06ED\uE003\uE004]/;

const ARABIC_INDIC_DIGITS = /^[\u0660-\u0669]+$/;

/**
 * An alif written straight after a sign, ending the word (لِيَذَّكَّرُوۡا ۖ ز ا in 25:50, the only
 * one): it belongs to no word, the QPC Nastaleeq text of the same edition has none, and
 * AlQalamQuran would draw it as a letter standing alone. It is left out.
 */
const STRAY_ALIF = new RegExp(`([${String.fromCharCode(...SIGN_CHARS)}])\u0627$`);

/** Arabic-Indic digits (U+0660–0669) → Urdu digits (U+06F0–06F9), as a Pakistani Mushaf prints them. */
export function urduDigits(n: number | string): string {
  return String(n).replace(/[0-9\u0660-\u0669]/g, (d) => {
    const c = d.charCodeAt(0);
    return String.fromCharCode(0x06f0 + (c >= 0x0660 ? c - 0x0660 : c - 0x30));
  });
}

/** The ayah-end ornament with the number inside it, as AlQalamQuran draws U+06DD + Urdu digits. */
export function ayahMarker(n: number): string {
  return '\u06DD' + urduDigits(n);
}

/** One Indo-Pak word with formatting removed and jazm as AlQalamQuran's Pakistani curl. */
export function indoPakWord(word: string): string {
  return word.replace(FORMATTING, '').replace(/\u06E1/g, '\u0652');
}

function isSign(ch: string): boolean {
  return SIGN.has(ch.codePointAt(0)!);
}

/**
 * Words the source writes with a space inside (assets/mushaf/indopak-split-words.json, from
 * quran.com's word list): وَ يُقِيۡمُوۡنَ, ذٰ لِكُمۡ. A line alone can't tell that space from
 * the one between words, so callers pass the list and those words stay one token.
 */
export type SplitWords = ReadonlySet<string>;

const MARK_START = /^[\u0614\u064B-\u0657\u0670\u06DC\u06DF\u06E1\u06E2\u06E4\u06E6\u06E8\u06EB\u06ED\uE003\uE004]/;

const SIGNS = new RegExp(`[${String.fromCharCode(...SIGN_CHARS)}]`, 'g');

/**
 * A split word's form for lookup: the source's jazm or the Pakistani one match alike, and a
 * sign written on its last piece (مُّفۡتَـرً ىؕ) or after a space, as a quote writes it
 * (مُّفۡتَـرً ى ؕ), is no part of it.
 */
const splitKey = (pieces: string): string =>
  pieces.replace(FORMATTING, '').replace(SIGNS, '').replace(/\u06E1/g, '\u0652');

/**
 * A list of split words as looked up: keyed by `splitKey`, so text that has been through
 * `indoPakWord` (a quote, the Daily Ayah, the widget) finds its words as the Mushaf's lines do.
 * quran.com counts signs written after a word as part of it (بِهٰذَ ا ۖ ق, اللّٰهِ قفؔ): an entry
 * ends before its first piece that is a sign, as the tokenizer places signs itself.
 */
interface SplitIndex { keys: Set<string>; max: number }
const splitIndexes = new WeakMap<SplitWords, SplitIndex>();

function splitIndex(splitWords: SplitWords): SplitIndex {
  let index = splitIndexes.get(splitWords);
  if (!index) {
    const keys = new Set<string>();
    let max = 1;
    splitWords.forEach((w) => {
      const pieces = w.split(' ');
      const signAt = pieces.findIndex((p, i) => i > 0 && isSign(p));
      if (signAt > 0) pieces.length = signAt; // بِهٰذَ ا ۖ ق (24:16): the word is بِهٰذَ ا
      if (pieces.length < 2) return;
      keys.add(splitKey(pieces.join(' ')));
      max = Math.max(max, pieces.length);
    });
    index = { keys, max };
    splitIndexes.set(splitWords, index);
  }
  return index;
}

/** A zero-width space between two letters: what follows it starts the next word. */
const ZWSP_BEFORE_LETTER = /\u200B(?=[\u0621-\u063A\u0641-\u064A\u0671-\u06D3])/;

/**
 * A line's space-separated parts, formatting removed. Twice (3:50, 49:10) the source writes the
 * وَ of the next word after a zero-width space on the word before (عَلَيۡكُمۡ​وَ جِئۡتُكُمۡ), so
 * removing the space would join م to و; it is the next word's start, written apart.
 */
function rawParts(text: string): string[] {
  const out: string[] = [];
  let prefix = '';
  for (const raw of text.split(' ')) {
    const [head, ...rest] = raw.split(ZWSP_BEFORE_LETTER);
    const before = head.replace(FORMATTING, '');
    // Only a zero-width space after letters starts a new word; at a word's start it is nothing.
    const word = before ? before : raw.replace(FORMATTING, '');
    if (word) {
      out.push(prefix ? `${prefix} ${word}` : word);
      prefix = '';
    }
    if (before && rest.length) prefix = rest.join('').replace(FORMATTING, '');
  }
  if (prefix) out.push(prefix);
  return out;
}

/**
 * The words of a line, formatting removed, with split words put back together. The space
 * inside stays, as the hair's gap the print leaves where a word is written in pieces
 * (AlQalamQuran draws it 0.099 em wide), except before a mark: in الۡا َلۡبَابِ it only
 * separates the fatha from its alif.
 */
function wordsOf(text: string, splitWords?: SplitWords): string[] {
  return joinLonePrefixes(splitWordsOf(rawParts(text), splitWords));
}

function splitWordsOf(parts: string[], splitWords?: SplitWords): string[] {
  if (!splitWords || splitWords.size === 0) return parts;
  const { keys, max } = splitIndex(splitWords);
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    let k = Math.min(max, parts.length - i);
    for (; k > 1; k--) {
      const span = parts.slice(i, i + k);
      if (!span.slice(1).some((p) => isSign(p)) && keys.has(splitKey(span.join(' ')))) break;
    }
    let word = parts[i];
    for (let j = 1; j < k; j++) word += (MARK_START.test(parts[i + j]) ? '' : ' ') + parts[i + j];
    out.push(word);
    i += k - 1;
  }
  return out;
}

/** وَ or فَ written apart from the word it starts. */
const LONE_PREFIX = /^[\u0648\u0641]\u064E?$/;
const LETTER_START = /^[\u0621-\u063A\u0641-\u064A\u066E\u066F\u0671-\u06D3]/;

/**
 * A وَ or فَ written as a word of its own starts the next word: quran.com lists it apart in
 * four places (74:46, 103:3, 107:3, 109:5), but it is printed joined (وَلَاۤ in 109:5 as in
 * 109:3). At the end of a line it stays: the 16-line edition breaks inside the word there
 * once (3:129), as its print does.
 */
function joinLonePrefixes(parts: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    if (LONE_PREFIX.test(parts[i]) && i + 1 < parts.length && LETTER_START.test(parts[i + 1])) {
      out.push(`${parts[i]} ${parts[i + 1]}`);
      i++;
    } else {
      out.push(parts[i]);
    }
  }
  return out;
}

/**
 * Split one line (or ayah) of Indo-Pak text into words, signs and ayah numbers.
 *
 * - A token of Arabic-Indic digits is an ayah number.
 * - Signs written on a word (عَلَيۡهِمۡ​ۙ) or after a space become `sign` tokens; signs that
 *   are written together (ۛۚ, ۖۚ) stay one token, as the font stacks them.
 * - Letter-marks the source stores after a sign or alone (a lone ۢ after a space) belong to the
 *   word before; marks written on a sign standing alone stay with the sign.
 * - Tokens of nothing but formatting characters (﻿﻿ before an ayah number) are dropped.
 */
export function tokenizeIndoPak(text: string, splitWords?: SplitWords): QuranToken[] {
  const out: QuranToken[] = [];
  const push = (t: QuranToken) => out.push(t);
  for (const part of wordsOf(text, splitWords)) {
    const tok = part.replace(STRAY_ALIF, '$1');
    if (ARABIC_INDIC_DIGITS.test(tok)) {
      const n = parseInt(urduDigits(tok).replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0)), 10);
      push({ kind: 'ayah', n, text: ayahMarker(n) });
      continue;
    }
    // Walk the token: runs of sign characters become sign tokens, the rest is the word.
    let word = '';
    let sign = '';
    const flushWord = () => {
      if (!word) return;
      // Nothing but letter-marks (a lone ۢ, or the kasra of اللّٰهِ written after its ۚ in
      // 13:13): they belong to the last word, even across a sign written between.
      let w = out.length - 1;
      while (w >= 0 && out[w].kind === 'sign') w--;
      const owner = out[w];
      const text = indoPakWord(word).trim();
      if (![...text].some((ch) => !LETTER_MARK.test(ch)) && owner?.kind === 'word') {
        owner.text += text;
      } else if (text) {
        // A word that starts with a mark (ۨاجۡتُثَّتۡ, the small noon written before the
        // alif) keeps the space it is written on in the source, so the mark has a base.
        push({ kind: 'word', text: LETTER_MARK.test(text[0]) ? ' ' + text : text });
      }
      word = '';
    };
    const flushSign = () => {
      if (sign) push({ kind: 'sign', text: sign });
      sign = '';
    };
    let wordInToken = false;
    for (const ch of tok) {
      if (isSign(ch)) {
        if (word) wordInToken = true;
        flushWord();
        sign += ch;
      } else if (sign && !word && LETTER_MARK.test(ch)) {
        if (wordInToken) {
          // A haraka stored after the sign that follows its letter (الدِّمَآءَۚ is
          // ء ۚ َ in the source): it belongs to the word, before the sign.
          (out[out.length - 1] as { text: string }).text += indoPakWord(ch);
        } else {
          sign += ch; // written on a sign standing alone (12:108: قف with ؔ over it): drawn with it
        }
      } else {
        flushSign();
        word += ch;
      }
    }
    flushWord();
    flushSign();
  }
  return out;
}

/**
 * A Mushaf page's line as printed: without the hizb sign ۞. quran.com's text opens each quarter
 * with it; the printed Pakistani Mushaf names the quarter in its margin instead, and draws
 * nothing in the line (تِلۡكَ الرُّسُلُ opens para 3 with no sign before it).
 */
export function printedLine(tokens: QuranToken[]): QuranToken[] {
  return tokens.some(isHizb) ? tokens.filter((t) => !isHizb(t)) : tokens;
}

const isHizb = (t: QuranToken): boolean => t.kind === 'sign' && t.text === '\u06DE';

/** The words of a text as one string: what a plain-text surface can show (no signs, no numbers). */
export function indoPakPlainWords(text: string, splitWords?: SplitWords): string {
  return tokenizeIndoPak(text, splitWords)
    .filter((t) => t.kind === 'word')
    .map((t) => t.text)
    .join(' ');
}
