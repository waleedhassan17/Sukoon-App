/**
 * "Sukoon · Daily Ayah": today's verse in Arabic (the Indo-Pak text of the
 * bundled Mushaf in AlQalamQuran, the app's own Arabic font), the app's hairline · diamond · hairline ornament, its
 * translation in the app language (Saheeh International, or Junagarhi in
 * Nastaliq) and, above, the Sukoon mark and the surah:ayah reference. The same
 * verse as the Home card; it turns over at local midnight and needs no
 * location or network.
 *
 * The verse is centred in the room it has, over the hero gradient with a
 * faint rosette in two corners (widgets/art.ts). Type, spacing and the line
 * budget come from lib/widgetView (pure, tested); a verse that does not fit ends
 * in "…" after a whole word, and a tap opens the reader at the verse.
 */

import React from 'react';
import { FlexWidget, OverlapWidget, SvgWidget, TextWidget } from 'react-native-android-widget';
import type { TextWidgetStyle } from 'react-native-android-widget';
import type { WidgetData } from '@/lib/widgetBridge';
import { AYAH_ARABIC_FONT, ayahMetrics, ayahView } from '@/lib/widgetView';
import type { AyahView } from '@/lib/widgetView';
import { backdropSvg, ornamentSvg, starSvg } from './art';
import { DARK, LIGHT, WIDGET_RADIUS } from './palette';
import type { Palette } from './palette';

interface Size {
  width: number;
  height: number;
}

/** dp, not sp: the widget is a fixed picture laid out to fit (see PrayerWidget). */
function Text({ text, style, lines = 1 }: { text: string; style: TextWidgetStyle; lines?: number }) {
  return <TextWidget text={text} maxLines={lines} truncate="END" allowFontScaling={false} style={style} />;
}

function frameStyle(c: Palette) {
  return {
    width: 'match_parent',
    height: 'match_parent',
    borderRadius: WIDGET_RADIUS,
    overflow: 'hidden',
    backgroundGradient: { from: c.from, to: c.to, orientation: 'TL_BR' },
  } as const;
}

export function AyahWidget({ c, v, size }: { c: Palette; v: AyahView | null; size: Size }) {
  if (!v) return <OverlapWidget clickAction="OPEN_APP" style={frameStyle(c)} />;
  const m = ayahMetrics(size.height);
  const translation = v.translationFont ? m.urdu : m.latin;
  const mark = (
    <FlexWidget key="mark" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: v.rtl ? 'flex-end' : 'flex-start' }}>
      {v.rtl ? null : <SvgWidget svg={starSvg(11, c.goldHex)} style={{ width: 11, height: 11, marginRight: 6 }} />}
      <Text
        text={v.rtl ? `${v.brand} · ${v.title}` : `${v.brand} · ${v.title}`.toUpperCase()}
        style={{ fontSize: v.rtl ? 12 : 10.5, fontWeight: '600', color: c.muted, ...(v.rtl ? {} : { letterSpacing: 1.3 }) }}
      />
      {v.rtl ? <SvgWidget svg={starSvg(11, c.goldHex)} style={{ width: 11, height: 11, marginLeft: 6 }} /> : null}
    </FlexWidget>
  );
  const reference = (
    <Text key="ref" text={v.reference} style={{ fontSize: 11.5, fontWeight: '600', color: c.accent }} />
  );
  return (
    <OverlapWidget clickAction="OPEN_URI" clickActionData={{ uri: v.uri }} accessibilityLabel={v.a11y} style={frameStyle(c)}>
      <SvgWidget svg={backdropSvg(size.width, size.height, c, { rtl: v.rtl, twin: true })} style={{ width: 'match_parent', height: 'match_parent' }} />
      <FlexWidget
        style={{
          width: 'match_parent',
          height: 'match_parent',
          flexDirection: 'column',
          paddingVertical: m.padV,
          paddingHorizontal: m.padH,
        }}
      >
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent', height: m.header, marginBottom: m.gap }}>
          {v.rtl ? [reference, mark] : [mark, reference]}
        </FlexWidget>
        <FlexWidget style={{ flex: 1, flexDirection: 'column', justifyContent: 'center', alignItems: 'center', width: 'match_parent' }}>
          <Text
            text={v.arabic}
            lines={v.lines.arabic}
            style={{
              fontFamily: AYAH_ARABIC_FONT,
              fontSize: v.arabicType.size,
              lineHeight: v.arabicType.line,
              color: c.text,
              textAlign: 'center',
              width: 'match_parent',
            }}
          />
          {m.ornament ? (
            <SvgWidget svg={ornamentSvg(84, c.goldHex)} style={{ width: 84, height: 10, marginVertical: (m.between - 10) / 2 }} />
          ) : (
            <FlexWidget style={{ width: 1, height: m.between }} />
          )}
          <Text
            text={v.translation}
            lines={v.lines.translation}
            style={{
              ...(v.translationFont ? { fontFamily: v.translationFont } : {}),
              fontSize: translation.size,
              lineHeight: translation.line,
              color: c.soft,
              textAlign: 'center',
              width: 'match_parent',
            }}
          />
        </FlexWidget>
      </FlexWidget>
    </OverlapWidget>
  );
}

/** The Daily Ayah widget at `now` for a widget of `info`'s size (dp), light and dark. */
export function renderAyahWidget(data: WidgetData | null, now: number, info: { width: number; height: number }) {
  const v = ayahView(data, now, info.height, info.width);
  const size = { width: info.width, height: info.height };
  return {
    light: <AyahWidget c={LIGHT} v={v} size={size} />,
    dark: <AyahWidget c={DARK} v={v} size={size} />,
  };
}
