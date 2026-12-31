# Android home-screen widgets and the next-prayer notification

Two widgets in the Android widget picker, each with its own preview:

- **Sukoon · Prayer Times** (2×2, resizable). It adapts to its size:
  - Small shows the next prayer, its time, a coarse countdown ("in 1 h 20 m") and the place.
  - Stretched to 4×2 or more, it adds the day's five times, with the next one highlighted.
  - With no location set it says "Open Sukoon to set your location".
  - A tap opens Prayer Times.
- **Sukoon · Daily Ayah** (4×2, resizable). It shows the same verse as the Home card:
  - Arabic in AlQalamQuran, the font the rest of the app uses for the Quran (Uthmani text from quran.com, as in the reader).
  - The translation in the app language: Saheeh International, or Junagarhi in Nastaliq, right to left.
  - The surah:ayah reference and a small Sukoon mark.
  - It turns over at local midnight and needs no location or network.
  - A tap opens the reader at that verse.

Two optional extras, both off by default:
- **Next prayer in notifications**: a quiet, ongoing line with a live countdown. The switch is in Salah Settings, under Home screen & notifications.
- **Quick Settings tile**: shows the next prayer. A tap opens Prayer Times.

Android only; iOS and web are untouched. Everything works offline, and nothing is sent anywhere (guarded by `__tests__/widgetPrivacy.test.ts`).

`expo-widgets` (stable from SDK 56) is the long-term path. Until the app moves past SDK 54 it uses `react-native-android-widget`.

## How it works

| Part | Role |
| --- | --- |
| `lib/widgetBridge.ts` | The one snapshot both widgets read (`sukoon_widget_v1`, `v: 2`). It holds `prayer` (a week of the prayer engine's own instants for the saved place, or null), `ayah` (today's verse), `locale` and `updatedAt`. "Next" is worked out when the widget is drawn, so a stored value never goes stale. No prayer time is calculated here. |
| `lib/dailyAyah.ts` + `assets/content/daily-ayahs.json` | 100 bundled verses. `pickForDate` gives `list[dayNumber % 100]` by the device's local day. |
| `lib/widgetView.ts` | What each widget says, as plain strings: EN/UR, RTL order, Jumu'ah on Fridays, the countdown, and the verse's line budget. |
| `widgets/PrayerWidget.tsx`, `widgets/AyahWidget.tsx` | The layouts, light and dark, from theme tokens (`widgets/palette.ts`). `widgets/render.ts` draws one by name. Each is one rounded, clipped frame: the hero gradient, then the art, then the content. The Prayer widget picks the richest of its layout plans that fits the widget's height. Its lines are measured as Android sets them (system text about 1.34 × its size, AlQalamQuran 1.74 ×), and optional lines are dropped (the Arabic name, then the place) so nothing is cut off. Text is in dp: a widget is a fixed picture, so it does not follow the phone's font scale. |
| `widgets/art.ts` | The SVG art, drawn by the library's `SvgWidget` (AndroidSVG). It covers the backdrop's glow and faint eight-fold rosette, the prayer glyphs, the progress ring and the hairline · diamond · hairline ornament. The ring fills from the last prayer to the next; the passed prayers' tiles are drawn quieter and the next one is solid gold. |
| `widgets/widgetTaskHandler.ts` + `index.ts` | The library's headless task: rebuild the snapshot if it is stale, from another day or another language, then draw. It is registered only on builds that have the native module. |
| `lib/glance.ts` | Rebuilds the snapshot, hands the native side its payload, and redraws the widgets. It runs after every `NotificationService.syncSchedule()` (app start, every foreground, a location or settings change, the background task) and whenever the app's language is set in code (`onLocaleChange`). |
| `modules/sukoon-glance` (Kotlin) | Three jobs, described below. |

What the Kotlin module does:
- **One exact alarm**, set for the next instant a widget changes: each prayer, each midnight in the location's zone, and each midnight on the device (for the new verse). That is about seven a day. It redraws, then re-arms itself.
- **The countdown alarm**, armed only while a Prayer widget is placed, for the next 5-minute step. It is a non-waking (`RTC`) windowed alarm: with the screen off it waits until the phone wakes, so it costs nothing while the phone is not in use. It redraws only the Prayer widget. The countdown rounds *up* to the step, so between redraws it reads "at most".
- **The extras**: it posts the ongoing notification (the system chronometer counts down with no wakeups) and runs the tile.

All of this is re-armed after a reboot, an update or a clock or timezone change. When there is no widget and the notification is off, the module keeps no alarm.

**Language.** The app has no language setting of its own: it follows the phone. When the phone's language changes, Android sends `LOCALE_CHANGED`, and the module redraws both widgets. If the app was not running, which is the usual case, the redraw starts a fresh process that reads the new language, so the widgets switch at once. If the app was running, its process keeps the old language until it restarts, and the widgets stay in step with the app: they switch with it.

## The verses

- `tools/daily-ayah-refs.txt` lists them, in rotation order.
- `npx sucrase-node tools/build-daily-ayahs.ts` fetches each one verbatim from the reader's own sources and writes the JSON:
  - Arabic: quran.com `text_uthmani`.
  - English: QuranEnc `english_saheeh`.
  - Urdu: QuranEnc `urdu_junagarhi`.
  - The text is cleaned by the same `lib/quranText.ts` as the reader, and Quran text is never typed by hand.
- After editing the list, rebuild. `__tests__/dailyAyah.test.ts` fails if the JSON and the list differ.

**Release gate: scholar sign-off.**
- Before a release, a qualified reviewer checks every verse and its two translations.
- Record it in the JSON's `review` field as `{ "by": "<name>", "at": "<YYYY-MM-DD>" }`.
- The builder resets `review` to null whenever the verses change.
- Do not ship while `review.by` is null.

## Building

This work adds native code, which has two consequences.

**Runtime version 1.2.0.** Over-the-air updates made from this work reach only binaries that have the native code. The live 1.1.0 binaries never get it.

**android/ is gitignored, and it is what EAS builds.** The widget plugin's native files therefore have to be in it before a build:

1. Back up `android/` (sources only).
2. Run `npx expo prebuild --platform android --no-install`.
3. Prebuild makes two unwanted changes; restore both from the backup:
   - It mangles the comment above `versionCode` in `android/app/build.gradle`.
   - It reorders the `<meta-data>` entries in `AndroidManifest.xml`.
4. Keep only these additions:
   - the `RNWidgetCollectionService` service and the two `.widget.*` receivers in the manifest;
   - `app/src/main/java/com/sukoon/app/widget/{Prayer,DailyAyah}.java`;
   - `res/xml/widgetprovider_{prayer,dailyayah}.xml` and `res/drawable/{prayer,dailyayah}_preview.png`;
   - `app/src/main/assets/fonts/{AlQalamQuran,JameelNooriNastaleeq}.ttf` (and no `UthmanicHafs.ttf`, which the widgets no longer use);
   - the two widget description strings and `expo_runtime_version` 1.2.0 in `strings.xml`.

Remove any `NextPrayer`/`PrayerTimes` widget files left from earlier builds of this branch.

Do not leave these files in `android/` when building a branch without this work: the provider classes need `react-native-android-widget`.

**Size.** The Nastaliq font for the Urdu widget is 10.8 MB (about 7 MB compressed in the APK). If that is too much, drop `JameelNooriNastaleeq.ttf` from the plugin's `fonts` in `app.json`. The Urdu line then uses the phone's own Urdu font: Noto Nastaliq or Naskh, depending on the phone.

Picker previews: `python3 tools/widget-previews.py` redraws `widgets/previews/*.png` from the widgets' own trees (the real `widgets/*.tsx`, light theme, English), through headless Chrome. Run it after changing either widget's look.

## Checking on a phone

**Adding the widgets**
- Both appear in the launcher's widget list with their previews: "Sukoon · Prayer Times" and "Sukoon · Daily Ayah".
- Salah Settings → "Add prayer widget" pins the Prayer one.

**Prayer Times**
- Small shows the next prayer, its time, "in … h … m" and the place.
- Stretched, it shows the five times with the next one highlighted.
- With no location, it says "Open Sukoon to set your location". A tap opens the app.
- With the screen on, the countdown steps down every 5 minutes. With the screen off, it updates soon after you wake the phone.
- At a prayer time it moves to the next prayer. After Isha it says "Tomorrow" with Fajr, and after midnight it goes back to "Next prayer".

**Daily Ayah**
- The Arabic is shaped correctly in AlQalamQuran, exactly as on the Home card: harakat placed and letters joined.
- English shows the Saheeh translation.
- Switch the phone's language to Urdu: the widget redraws with the Junagarhi translation in Nastaliq, right to left, and the reference and mark swap sides. The Prayer widget switches too.
- A long verse (Ayat al-Kursi) ends in "…". The tall size shows more lines.
- A tap opens the reader at that verse.
- It matches the Home card, and both change after midnight. To test, set the phone clock past midnight.

**Both widgets**
- **Multiple copies:** two of each on the home screen redraw together.
- **Reboot:** after restarting the phone, the widgets and the notification come back without opening the app.
- **App never opened after install:** the Daily Ayah widget still shows a verse; the Prayer widget asks for a location.
- **Dark mode:** both widgets follow the phone's theme.

**Extras**
- **Notification switch:**
  - Turning it on asks for notification permission if needed.
  - The line shows "Asr · 3:45 PM" with a live countdown, makes no sound or vibration, and moves on at each boundary.
  - It does not appear in the app's own Notifications screen.
- **Quick Settings tile:** add it from the edit panel. It shows the next prayer, and a tap opens Prayer Times.

**Battery**
- After a day with both widgets, Settings → Battery shows no notable use by Sukoon.
