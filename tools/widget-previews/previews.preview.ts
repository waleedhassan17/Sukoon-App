/**
 * Builds the two picker previews as HTML from the widgets' real trees (run by
 * tools/widget-previews/run.js, which screenshots them into widgets/previews).
 * Light theme, English, a fixed afternoon in Makkah and Ash-Sharh 94:5.
 */

import * as fs from 'fs';
import * as path from 'path';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { i18n } from '../../lib/i18n';
import type { PrayerKey } from '../../lib/prayerEngine';
import { dailyAyahs, dayNumber } from '../../lib/dailyAyah';
import { prayerSnapshotFrom, widgetDataFrom } from '../../lib/widgetBridge';
import { renderWidgetFor } from '../../widgets/render';
import { treeToHtml } from './html';

const { buildWidgetTree } = require('react-native-android-widget');

export const PREVIEWS = [
  { name: 'prayer', widget: 'Prayer', width: 180, height: 210 },
  { name: 'ayah', widget: 'DailyAyah', width: 360, height: 210 },
] as const;
const S = 3; // px per dp
const OUT = process.env.PREVIEW_HTML_DIR!;
const ROOT = path.join(__dirname, '..', '..');

// Makkah, UTC+3.
const ast = (d: number, h: number, m: number) => Date.UTC(2027, 0, d, h - 3, m);
function day(d: number) {
  const ts: Record<PrayerKey, number> = {
    fajr: ast(d, 5, 42), sunrise: ast(d, 7, 2), dhuhr: ast(d, 12, 26),
    asr: ast(d, 15, 45), maghrib: ast(d, 17, 50), isha: ast(d, 19, 20),
  };
  return { dateKey: `2027-01-${String(d).padStart(2, '0')}`, times: { ts } };
}
const NOW = ast(4, 14, 25); // Monday: next is Asr, "in 1 h 20 m"

const FONTS = ['AlQalamQuran', 'JameelNooriNastaleeq']
  .map((f) => `@font-face{font-family:'${f}';src:url('file://${ROOT}/assets/fonts/${f}.ttf')}`)
  .join('');

it('writes the picker previews as HTML', async () => {
  if (!OUT) throw new Error('Run through tools/widget-previews/run.js');
  await AsyncStorage.clear();
  await i18n.setLocale('en');
  const prayer = prayerSnapshotFrom([day(4), day(5), day(6)], 'Makkah', 'Asia/Riyadh');
  const verse = dailyAyahs().find((a) => a.surah === 94 && a.ayah === 5)!;
  const data = { ...widgetDataFrom(prayer, NOW, 'en'), ayah: verse, ayahDay: dayNumber(new Date(NOW)) };
  fs.mkdirSync(OUT, { recursive: true });
  for (const p of PREVIEWS) {
    const tree = buildWidgetTree(renderWidgetFor(p.widget, data, NOW, p)[`light`]);
    const page =
      `<!doctype html><meta charset="utf-8"><style>${FONTS} html,body{margin:0;background:transparent}</style>` +
      `<div style="width:${p.width * S}px;height:${p.height * S}px;display:flex;flex-direction:column">${treeToHtml(tree, S)}</div>`;
    fs.writeFileSync(path.join(OUT, `${p.name}.html`), page);
    fs.writeFileSync(path.join(OUT, `${p.name}.size`), `${p.width * S},${p.height * S}`);
  }
});
