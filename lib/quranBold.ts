/**
 * Bold Quran text, where it can be drawn in AlQalamQuran.
 *
 * AlQalamQuran has one weight. On Android a Text that asks for bold is drawn in AlQalamQuran
 * emboldened only once the app's native side has registered the font (modules/sukoon-glance,
 * from v1.5.2). Without that, Android looks for an AlQalamQuran_bold file, finds none and
 * draws the system's Arabic font instead, so on an older binary Quran text stays regular. The
 * web emboldens the font itself.
 */
import { Platform, type TextStyle } from 'react-native';
import { glanceNative } from '../modules/sukoon-glance';

let weight: TextStyle['fontWeight'] | null = null;

/** '700' where bold AlQalamQuran can be drawn, otherwise undefined (regular). */
export function quranBoldWeight(): TextStyle['fontWeight'] {
  if (weight === null) {
    let ok = Platform.OS === 'web';
    if (Platform.OS === 'android') {
      const native = glanceNative();
      try {
        ok = typeof native?.quranFontRegistered === 'function' && native.quranFontRegistered() === true;
      } catch {
        ok = false;
      }
    }
    weight = ok ? '700' : undefined;
  }
  return weight ?? undefined;
}

/** A style making Quran text bold where it can be (empty where it cannot). */
export function quranBoldStyle(): TextStyle {
  const w = quranBoldWeight();
  return w ? { fontWeight: w } : {};
}
