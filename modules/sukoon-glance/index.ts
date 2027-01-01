/**
 * JS side of the local `sukoon-glance` Expo module (Android only; see
 * android/src/main/java/expo/modules/sukoonglance/Glance.kt).
 *
 * Null-safe by design: on iOS, on the web, under Jest, and on any binary built
 * before this module existed, `glanceNative()` is null and callers skip the
 * call, so the JS can never crash for want of the native side.
 */

export interface GlanceEntry {
  /** Epoch ms of the prayer. */
  at: number;
  /** Ready-made, localized title, e.g. "Asr · 3:45 PM". */
  title: string;
}

export interface GlancePayload {
  /** Instants at which a glance changes (each salah, each midnight in the location's zone). */
  ticks: number[];
  /** The next prayers, in order. */
  entries: GlanceEntry[];
  /** The persistent next-prayer notification is on. */
  ongoing: boolean;
  /** Notification body (e.g. "Next prayer · Lahore"). */
  text: string;
  /** Name of the notification channel, as shown in Android's settings. */
  channelName: string;
  /** Subtitle of the Quick Settings tile. */
  tileLabel: string;
  /** Deep link opened by the notification and the tile. */
  uri: string;
}

interface GlanceNative {
  sync(json: string): boolean;
  clear(): boolean;
  hasWidgets(): boolean;
  /** AlQalamQuran is registered, so Quran text may be bold (absent before v1.5.2). */
  quranFontRegistered?(): boolean;
}

let cached: GlanceNative | null | undefined;

export function glanceNative(): GlanceNative | null {
  if (cached !== undefined) return cached;
  cached = null;
  try {
    const { Platform } = require('react-native');
    if (Platform.OS !== 'android') return cached;
    const core = require('expo-modules-core');
    cached = (core?.requireOptionalNativeModule?.('SukoonGlance') as GlanceNative | null) ?? null;
  } catch {
    cached = null;
  }
  return cached;
}
