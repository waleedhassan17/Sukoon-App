/**
 * Pure text clean-up for Quran text and translations, shared by the reader
 * (lib/quranService.ts), the bundled daily-ayah list (tools/build-daily-ayahs.ts)
 * and anything else that shows a verse, so the same ayah reads the same
 * everywhere. No imports: safe in tests, scripts and the widget task.
 */

/**
 * Strip HTML tags, decode entities, and clean up translation text.
 * The alquran.cloud API sometimes returns translations with HTML tags like:
 *   <span class="h">, <sup foot_note="...">1</sup>, etc.
 * These must be removed before display.
 */
export function stripHtmlFromTranslation(text: string): string {
  if (!text) return '';
  return standardArabicLetters(text
    .replace(/<[^>]+>/g, '')              // Remove all HTML tags
    .replace(/&nbsp;/g, ' ')              // Non-breaking space
    .replace(/&amp;/g, '&')               // Ampersand
    .replace(/&lt;/g, '<')                // Less-than
    .replace(/&gt;/g, '>')                // Greater-than
    .replace(/&quot;/g, '"')             // Double quote
    .replace(/&#39;/g, "'")              // Single quote
    .replace(/&#x27;/g, "'")             // Single quote (hex)
    .replace(/&#(\d+);/g, (_, code) =>    // Numeric entities
      String.fromCharCode(parseInt(code, 10)))
    .replace(/\s{2,}/g, ' ')              // Collapse multiple spaces
    .trim());
}

/** Arabic presentation-form letters: positional forms (U+FB50–U+FBFF, U+FE80–U+FEFC). */
const PRESENTATION_LETTERS = /[\uFB50-\uFBFF\uFE80-\uFEFC]/g;

/**
 * Arabic presentation forms → the ordinary letters.
 *
 * Some sources store a few letters as legacy positional forms: QuranEnc's
 * Junagarhi Urdu has U+FEFB "ﻻ" for lam-alef in words like والا, and U+FEC7 for
 * the zah of حفاظت. Jameel Noori Nastaleeq has no glyphs for those code points,
 * so the phone drew those letters mid-word in a fallback font. NFKC maps each
 * to the plain letters, which the font then joins itself; the words are
 * unchanged.
 *
 * Only letter forms are converted: the spacing harakat forms (U+FE70–U+FE7F)
 * would gain a space, and honorific ligatures such as ﷺ would expand into a
 * whole phrase.
 */
export function standardArabicLetters(text: string): string {
  return text.replace(PRESENTATION_LETTERS, (c) => c.normalize('NFKC'));
}

/** True when `text` still holds presentation-form letters (see standardArabicLetters). */
export function hasPresentationLetters(text: string | null | undefined): boolean {
  return !!text && /[\uFB50-\uFBFF\uFE80-\uFEFC]/.test(text);
}

/**
 * Indo-Pak Quran text (quran.com text_indopak, the QUL Mushaf layouts) writes jazm as
 * U+06E1. AlQalamQuran draws U+06E1 as a small round circle and puts the jazm of the
 * Pakistani Mushaf, the open curl over the ل of تِلۡكَ, on U+0652. Same sign, so jazm
 * is drawn with U+0652. Only for Indo-Pak text shown in AlQalamQuran.
 */
export function indoPakForAlQalam(text: string): string {
  return text.replace(/\u06E1/g, '\u0652');
}

/** QuranEnc translation text: footnote markers like "[1]" out, then HTML. */
export function cleanQuranEncTranslation(text: string | null | undefined): string {
  return stripHtmlFromTranslation((text || '').replace(/\[\d+\]/g, '').trim());
}

/**
 * Clean Uthmani text for display by:
 * 1. Stripping Quranic annotation marks that render as visible white/green dots:
 *    - U+0615-U+061A — Tajweed marks (small high tah, small high ligature, etc.)
 *    - U+06D6-U+06DC — Quranic stop signs (small high sad, small high ain, etc.)
 *    - U+06DF (۟) ARABIC SMALL HIGH ROUNDED ZERO — round green/white dots
 *    - U+06E0 (۠) ARABIC SMALL HIGH UPRIGHT RECTANGULAR ZERO — small rectangles
 *    - U+06E1 (ۡ) ARABIC SMALL HIGH DOTLESS HEAD OF KHAH — white spots!
 *    - U+06E2 (ۢ) ARABIC SMALL HIGH MEEM ISOLATED FORM
 *    - U+06E3 (ۣ) ARABIC SMALL LOW SEEN
 *    - U+06E4 (ۤ) ARABIC SMALL HIGH MADDA
 *    - U+06E5 (ۥ) ARABIC SMALL HIGH YEH
 *    - U+06E6 (ۦ) ARABIC SMALL HIGH NOON
 *    - U+06E7 (ۧ) ARABIC SMALL HIGH UTURN
 *    - U+06E8 (ۨ) ARABIC SMALL HIGH DOTTED NOON PLACEHOLDER
 *    - U+06EA (۪) ARABIC EMPTY CENTRE LOW STOP
 *    - U+06EB (۫) ARABIC EMPTY CENTRE HIGH STOP
 *    - U+06EC (۬) ARABIC ROUNDED HIGH STOP WITH FILLED CENTRE
 *    - U+06ED (ۭ) ARABIC SMALL LOW MEEM
 *    - U+08D4-U+08E1 — Extended Arabic supplement annotation marks
 * 2. KEEP normal diacritics: fatha (َ), kasra (ِ), damma (ُ), sukun (ْ), shadda (ّ), etc.
 * 3. Converting Arabic Presentation Forms (U+FB50-U+FDFF) to standard Arabic
 * 4. Normalizing Unicode NFC for consistent rendering
 */
export function cleanUthmaniText(text: string): string {
  if (!text) return '';

  // Strip ALL unusual annotation marks that cause visible white/green dots
  // Includes U+06E1 (the main culprit for white spots) and tajweed marks
  // KEEP normal tashkeel: U+064B-U+065F (fatha, kasra, damma, shadda, sukun, etc.)
  let cleaned = text.replace(/[\u0615-\u061A\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED\u08D4-\u08E1]/g, '');

  // Normalize to NFC
  cleaned = cleaned.normalize('NFC');

  // Convert Arabic Presentation Forms to standard Arabic for proper joining
  const presentationToStandard: Record<string, string> = {
    // Arabic Presentation Forms-A mappings
    '\uFB50': '\u0671', '\uFB51': '\u0671', // ٱ
    '\uFB52': '\u067B', '\uFB53': '\u067B', '\uFB54': '\u067B', '\uFB55': '\u067B', // ٻ
    '\uFB56': '\u067E', '\uFB57': '\u067E', '\uFB58': '\u067E', '\uFB59': '\u067E', // پ
    '\uFB5A': '\u0680', '\uFB5B': '\u0680', '\uFB5C': '\u0680', '\uFB5D': '\u0680', // ڀ
    '\uFB5E': '\u067A', '\uFB5F': '\u067A', '\uFB60': '\u067A', '\uFB61': '\u067A', // ښ
    '\uFB62': '\u067F', '\uFB63': '\u067F', '\uFB64': '\u067F', '\uFB65': '\u067F', // ڟ
    '\uFB66': '\u0679', '\uFB67': '\u0679', '\uFB68': '\u0679', '\uFB69': '\u0679', // ٹ
    '\uFB6A': '\u0684', '\uFB6B': '\u0684', '\uFB6C': '\u0684', '\uFB6D': '\u0684', // ڤ
    '\uFB6E': '\u0683', '\uFB6F': '\u0683', '\uFB70': '\u0683', '\uFB71': '\u0683', // ڣ
    '\uFB72': '\u0687', '\uFB73': '\u0687', '\uFB74': '\u0687', '\uFB75': '\u0687', // ڧ
    '\uFB76': '\u068C', '\uFB77': '\u068C', '\uFB78': '\u068C', '\uFB79': '\u068C', // ڬ
    '\uFB7A': '\u068E', '\uFB7B': '\u068E', '\uFB7C': '\u068E', '\uFB7D': '\u068E', // ڮ
    '\uFB7E': '\u068D', '\uFB7F': '\u068D', '\uFB80': '\u068D', '\uFB81': '\u068D', // ڭ
    '\uFB82': '\u068F', '\uFB83': '\u068F', // گ
    '\uFB84': '\u0691', '\uFB85': '\u0691', // ڱ
    '\uFB86': '\u06A9', '\uFB87': '\u06A9', // ک
    '\uFB88': '\u06AF', '\uFB89': '\u06AF', // گ
    '\uFB8A': '\u06B3', '\uFB8B': '\u06B3', // ڳ
    '\uFB8C': '\u06B1', '\uFB8D': '\u06B1', // ڱ
    '\uFB8E': '\u06BA', '\uFB8F': '\u06BA', '\uFB90': '\u06BA', '\uFB91': '\u06BA', // ں
    '\uFB92': '\u06BB', '\uFB93': '\u06BB', '\uFB94': '\u06BB', '\uFB95': '\u06BB', // ڻ
    '\uFB96': '\u06C0', '\uFB97': '\u06C0', '\uFB98': '\u06C0', '\uFB99': '\u06C0', // ۀ
    '\uFB9A': '\u06C1', '\uFB9B': '\u06C1', '\uFB9C': '\u06C1', '\uFB9D': '\u06C1', // ہ
    '\uFB9E': '\u06C2', '\uFB9F': '\u06C2', // ۂ
    '\uFBA0': '\u06C3', '\uFBA1': '\u06C3', // ع
    '\uFBA2': '\u06C5', '\uFBA3': '\u06C5', // ۆ
    '\uFBA4': '\u06C6', '\uFBA5': '\u06C6', // ۇ
    '\uFBA6': '\u06C7', '\uFBA7': '\u06C7', // ۈ
    '\uFBA8': '\u06C8', '\uFBA9': '\u06C8', // ۉ
    '\uFBAA': '\u06C9', '\uFBAB': '\u06C9', // ۊ
    '\uFBAC': '\u06CA', '\uFBAD': '\u06CA', // ۋ
    '\uFBAE': '\u06CB', '\uFBAF': '\u06CB', // ی
    '\uFBB0': '\u06CC', '\uFBB1': '\u06CC', // ی
  };

  // Convert Presentation Forms-A
  for (const [pres, standard] of Object.entries(presentationToStandard)) {
    cleaned = cleaned.split(pres).join(standard);
  }

  return cleaned.trim();
}
