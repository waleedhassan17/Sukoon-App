/**
 * MushafScreen — 15-line & 16-line Quran readers (Arabic only), served from the
 * BUNDLED layout JSON (assets/mushaf/*.json, built from the QUL databases).
 * Route: /quran/mushaf?lines=15|16&startPage=<n>&juz=<n>
 *
 * Each Quran page fills the FULL screen and is set like a printed Pakistani Mushaf: the
 * surah, page number and para across the top, the lines inside a double rule with a rule
 * under every line, and the first line of a para in a band. The list is paged so exactly ONE
 * page shows at a time. Lines are set like the printed page (components/quran/QuranLine.tsx):
 * one font size per page, in the heavy strokes of print, every line justified to both
 * margins, stop signs between the words and each ayah number in its ornament.
 */

import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Dimensions,
  type ViewToken,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { printedLine, urduDigits } from '@/lib/indoPak';
import { quranBoldStyle } from '@/lib/quranBold';
import { useLocalSearchParams } from 'expo-router';
import { useSafeBack } from '@/lib/useSafeBack';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@/contexts/ThemeContext';
import Hero, { HeroBackButton } from '@/components/Hero';
import { QuranService, SurahMeta } from '@/lib/quranService';
import type { QuranToken } from '@/lib/indoPak';
import QuranLine, { mushafFontSize, openingPageSize, OPENING_GAP, ROW_EM } from '@/components/quran/QuranLine';
import {
  getLayout,
  getPageRows,
  buildPageSurahMap,
  juzForPage,
  pageTokens,
  bismillahTokens,
  bannerHasBismillah,
  headerSurahs,
  paraName,
  surahAyahs,
  surahHeaderName,
  MushafLayout,
  MushafRow,
} from '@/lib/mushafService';

const { width: SW, height: SH } = Dimensions.get('window');

/**
 * A standard page, as printed: the header (surah · page · para), then a heavy outer rule, a
 * gap and a thin inner rule round the lines, with a hairline rule under every line. The text
 * keeps LINE_PAD from the inner rule, room for ink that reaches past a line's ends.
 */
const PAGE_PAD_X = 10;
const PAGE_PAD_Y = 8;
const HEADER_H = 30;
const FRAME_OUTER = 2;
const FRAME_GAP = 2;
const FRAME_INNER = 1;
const LINE_PAD = 10;
/** Width of a page's text: the screen less the page padding, the frame and the text's margin. */
const TEXT_WIDTH = SW - 2 * (PAGE_PAD_X + FRAME_OUTER + FRAME_GAP + FRAME_INNER + LINE_PAD);
/** Height a standard page's lines share: the page less its padding, header and frame. */
const PAGE_CHROME = 2 * PAGE_PAD_Y + HEADER_H + 2 * (FRAME_OUTER + FRAME_GAP + FRAME_INNER);
const OPENING_TEXT_WIDTH = SW - 2 * (10 + 4 + 4 + 1.5 + 10);
/**
 * A surah banner takes one row of the page, as the heading takes one line in print, the one
 * that carries the Bismillah too (a one-line heading of the 16-line edition): its name on the
 * right, the Bismillah in the middle and its number of ayahs on the left, as Taj prints it.
 * Sized from the page's font size, so a page of headings keeps the size of the rest.
 */
const BANNER_TEXT = 0.8; // the surah name and a banner's Bismillah, in em of the page's text
const HEADING_SIDE = 0.7; // a one-line heading's name and ayah count, in em of the page's text
/** Three of AlQalamQuran's spaces (0.1 em each): a visible gap between a label and its number. */
const WIDE_GAP = '   ';
/**
 * The opening pages' crown, every line of it with a set height: margins 4 + 6, border, padding,
 * two ۞ (20 each), the surah's name (40), the line under it (15) and three gaps of 3.
 */
const OPENING_CROWN = 4 + 6 + 2 * 1 + 2 * 12 + 2 * 20 + 40 + 15 + 3 * 3;
/** The opening pages' frame: page padding, borders, crown, two ornaments and the page number. */
const OPENING_CHROME = 16 + 2 * (4 + 4 + 1.5 + 8) + OPENING_CROWN + 2 * 23 + 24;

function one(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? '';
}

/**
 * A banner's title: the "سورة" prefix only when the name doesn't already include it, the jazm
 * as AlQalamQuran's Pakistani curl (U+0652, not the round U+06E1 the surah list writes), and
 * the number in Urdu digits until the list has loaded.
 */
function surahTitle(name: string | undefined, num: number): string {
  if (!name) return `سُورَة ${urduDigits(num)}`;
  const shown = name.replace(/\u06E1/g, '\u0652');
  const bare = shown.replace(/[ً-ْٰٓ-ٕـ]/g, '');
  return bare.includes('سور') ? shown : `سُورَةُ ${shown}`;
}

export default function MushafScreen() {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const goBack = useSafeBack('/quran');
  const params = useLocalSearchParams();

  const linesPerPage = one(params.lines) === '16' ? 16 : 15;
  const layout: MushafLayout = useMemo(() => getLayout(linesPerPage), [linesPerPage]);
  const startPage = Math.min(Math.max(1, Number(one(params.startPage)) || 1), layout.totalPages);
  const title = `${linesPerPage} Lines Quran`;

  const [surahMap, setSurahMap] = useState<Map<number, SurahMeta>>(new Map());
  const pageSurahMap = useMemo(() => buildPageSurahMap(layout), [layout]);
  const mountedRef = useRef(true);

  // The page height = the measured height of the list viewport, so exactly one
  // page fills the screen (paging snaps to it). Estimate until measured.
  const [pageHeight, setPageHeight] = useState(SH - insets.top - 64 - insets.bottom);
  // The list mounts once the viewport is measured, opened at the start page; until then the
  // start page is drawn on its own at the estimated height, so the first frame is the page.
  const [measured, setMeasured] = useState(false);

  // Every page, so the reader can turn back from the page it opened at.
  const pageNumbers = useMemo(() => Array.from({ length: layout.totalPages }, (_, i) => i + 1), [layout.totalPages]);

  // The page in view: the header's para follows it, and a new page height keeps it in view.
  const [currentPage, setCurrentPage] = useState(startPage);
  const currentRef = useRef(startPage);
  const listRef = useRef<FlatList<number>>(null);
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const p = viewableItems[0]?.item as number | undefined;
    if (p && p !== currentRef.current) {
      currentRef.current = p;
      setCurrentPage(p);
    }
  }).current;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 60 }).current;
  const listHeight = useRef(0);
  const openedAt = useRef(startPage);
  useEffect(() => {
    // Opened again at another page while on screen (a link to this route with a new startPage).
    if (startPage === openedAt.current) return;
    openedAt.current = startPage;
    currentRef.current = startPage;
    setCurrentPage(startPage);
    listRef.current?.scrollToOffset({ offset: (startPage - 1) * pageHeight, animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startPage]);
  useEffect(() => {
    // The viewport changed size after the list mounted (split screen): stay on the same page.
    if (!measured) return;
    if (listHeight.current && listHeight.current !== pageHeight) {
      listRef.current?.scrollToOffset({ offset: (currentRef.current - 1) * pageHeight, animated: false });
    }
    listHeight.current = pageHeight;
  }, [pageHeight, measured]);

  useEffect(() => {
    mountedRef.current = true;
    QuranService.getAllSurahs()
      .then((list) => { if (mountedRef.current) setSurahMap(new Map(list.map((s) => [s.number, s]))); })
      .catch(() => {});
    return () => { mountedRef.current = false; };
  }, []);

  /* ── One line (banner / bismillah / ayah), full width, at the page's font size ── */
  const renderRow = useCallback((row: MushafRow, key: string, fs: number, tokens: QuranToken[], withBismillah = false, band = false) => {
    if (row.t === 's') {
      const meta = surahMap.get(row.n || 0);
      const rowH = ROW_EM * fs;
      const orn = [styles.bannerOrn, { backgroundColor: theme.onHeroWarm + '88', width: fs * 1.6 }];
      const band = [styles.banner, { height: rowH - 0.2 * fs, borderRadius: 0.5 * fs, borderColor: theme.onHeroWarm + '66' }];
      if (withBismillah) {
        const side = [styles.headingSide, quranBoldStyle(), { fontSize: HEADING_SIDE * fs }];
        return (
          <View key={key} style={[styles.bannerWrap, { height: rowH }]}>
            <LinearGradient
              colors={theme.headerGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[band, styles.headingLine, { paddingHorizontal: 0.5 * fs, gap: 0.4 * fs }]}
            >
              <Text allowFontScaling={false} style={[side, { textAlign: 'left' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {`اٰيَاتُهَا${WIDE_GAP}${urduDigits(surahAyahs(row.n || 0, linesPerPage).length)}`}
              </Text>
              <QuranLine tokens={bismillahTokens()} fontSize={BANNER_TEXT * fs} centred color="#fff" markerColor="#fff" bold />
              <Text allowFontScaling={false} style={[side, { textAlign: 'right' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {surahTitle(meta?.name, row.n || 0)}
              </Text>
            </LinearGradient>
          </View>
        );
      }
      return (
        <View key={key} style={[styles.bannerWrap, { height: rowH }]}>
          <LinearGradient colors={theme.headerGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={band}>
            <View style={[styles.bannerTitle, { height: rowH - 0.2 * fs, gap: 0.6 * fs }]}>
              <View style={orn} />
              <Text allowFontScaling={false} style={[styles.bannerArabic, quranBoldStyle(), { fontSize: BANNER_TEXT * fs }]} numberOfLines={1}>
                {surahTitle(meta?.name, row.n || 0)}
              </Text>
              <View style={orn} />
            </View>
          </LinearGradient>
        </View>
      );
    }
    if (row.t === 'b') {
      return (
        <View key={key} style={styles.lineWrap}>
          <QuranLine tokens={bismillahTokens()} fontSize={fs} centred color={theme.primary} markerColor={theme.primaryMuted} bold />
        </View>
      );
    }
    return (
      <View key={key} style={styles.lineWrap}>
        <QuranLine
          tokens={printedLine(tokens)}
          fontSize={fs}
          centred={row.c === 1}
          color={band ? '#fff' : theme.arabicText}
          markerColor={band ? '#fff' : theme.primaryMuted}
          bold
        />
      </View>
    );
  }, [surahMap, theme, linesPerPage]);

  const renderPage = useCallback(({ item: pageNumber }: { item: number }) => {
    const rows = getPageRows(layout, pageNumber);
    const tokens = pageTokens(layout, pageNumber);
    const juz = juzForPage(layout, pageNumber);
    // A one-line heading (16-line edition) carries the Bismillah in its banner.
    const bismillahIn = (i: number) => bannerHasBismillah(rows, i);
    // Every row, a line of text or a heading, has an equal share of the page, as printed (16
    // lines of the 16-line edition, headings included); a page of fewer rows (the last) keeps
    // that share and sits in the middle of the frame.
    const slots = Math.max(linesPerPage, rows.length);
    const bodyH = pageHeight - PAGE_CHROME;
    const slotH = bodyH / slots;
    const isShort = slots > rows.length;
    const fs = mushafFontSize(linesPerPage, pageNumber, TEXT_WIDTH, bodyH, slots);
    // A para's first line is set in a band, as printed (every para that opens with a line of
    // text opens its page with it; the others open with their surah's heading).
    const paraOpens = layout.juzPages[juz - 1] === pageNumber && rows[0]?.t === 'a';

    // ── Ornate opening pages: Al-Fatiha (1) & Al-Baqarah (2) ──
    if (pageNumber <= 2) {
      const sNum = rows.find((r) => r.t === 's')?.n || pageSurahMap[pageNumber];
      const meta = surahMap.get(sNum);
      const contentRows = rows.filter((r) => r.t !== 's');
      const open = openingPageSize(linesPerPage, pageNumber, OPENING_TEXT_WIDTH, pageHeight - OPENING_CHROME, contentRows.length);
      return (
        <View style={[styles.page, { height: pageHeight }]}>
          <View style={[styles.pageBorder, styles.openBorder, { borderColor: theme.accentWarm, backgroundColor: theme.surfaceElevated }]}>
            <View style={[styles.pageBorderInner, { borderColor: theme.accentWarm + '66' }]}>
              <Corners tint={theme.accentWarm} />
              <LinearGradient colors={theme.headerGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.openCrown, { borderColor: theme.onHeroWarm + '88' }]}>
                <Text allowFontScaling={false} style={[styles.openCrownDeco, { color: theme.onHeroWarm }]}>۞</Text>
                <Text allowFontScaling={false} style={[styles.openCrownArabic, quranBoldStyle()]} numberOfLines={1}>{surahTitle(meta?.name, sNum)}</Text>
                {!!meta?.englishName && (
                  <Text allowFontScaling={false} style={styles.openCrownSub} numberOfLines={1}>{meta.englishName} · {meta.numberOfAyahs} Ayahs · {meta.revelationType}</Text>
                )}
                <Text allowFontScaling={false} style={[styles.openCrownDeco, { color: theme.onHeroWarm }]}>۞</Text>
              </LinearGradient>
              <Ornament tint={theme.accentWarm} />
              <View style={styles.openBody}>
                <View style={{ width: open.width, alignSelf: 'center', gap: open.fontSize * OPENING_GAP }}>
                  {rows.map((r, idx) => (r.t === 's' ? null : renderRow(r, `${pageNumber}-${idx}`, open.fontSize, tokens[idx])))}
                </View>
              </View>
              <Ornament tint={theme.accentWarm} />
              <Text allowFontScaling={false} style={[styles.pageNum, { color: theme.primaryMuted }]}>{pageNumber} / {layout.totalPages}</Text>
            </View>
          </View>
        </View>
      );
    }

    // ── Standard page, ruled as printed ──
    const ink = theme.arabicText;
    const bold = quranBoldStyle();
    // The header as both editions print it: the surahs on the left (each that begins on the
    // page, else the one it continues), the page number, the para on the right.
    const paraLabel = `${paraName(juz)} ${urduDigits(juz)}`;
    const surahLabel = headerSurahs(layout, pageNumber, pageSurahMap)
      .map((n) => `${surahHeaderName(surahMap.get(n)?.name)} ${urduDigits(n)}`.trim())
      .join(WIDE_GAP);
    const side = [styles.headerSide, bold, { color: ink }];
    return (
      <View style={[styles.page, { height: pageHeight }]}>
        <View style={styles.printHeader}>
          <Text allowFontScaling={false} style={[side, { textAlign: 'left' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {surahLabel}
          </Text>
          <Text allowFontScaling={false} style={[styles.headerPage, bold, { color: ink }]} accessibilityLabel={`Page ${pageNumber} of ${layout.totalPages}`}>
            {urduDigits(pageNumber)}
          </Text>
          <Text allowFontScaling={false} style={[side, { textAlign: 'right' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {paraLabel}
          </Text>
        </View>
        <View style={[styles.frameOuter, { borderColor: ink, backgroundColor: theme.surfaceElevated }]}>
          <View style={[styles.frameInner, { borderColor: ink }, isShort && styles.bodyCentered]}>
            {rows.map((r, idx) => {
              const last = idx === rows.length - 1;
              return (
                <View
                  key={`${pageNumber}-${idx}`}
                  style={[
                    styles.slot,
                    { height: slotH, borderColor: ink + '66' },
                    (!last || isShort) && { borderBottomWidth: RULE },
                    isShort && idx === 0 && { borderTopWidth: RULE },
                  ]}
                >
                  {paraOpens && idx === 0 ? (
                    <LinearGradient colors={theme.headerGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
                  ) : null}
                  {renderRow(r, `${pageNumber}-${idx}-l`, fs, tokens[idx], bismillahIn(idx), paraOpens && idx === 0)}
                </View>
              );
            })}
          </View>
        </View>
      </View>
    );
  }, [layout, surahMap, pageSurahMap, theme, pageHeight, linesPerPage, renderRow]);

  const getItemLayout = useCallback((_: any, index: number) => ({
    length: pageHeight, offset: pageHeight * index, index,
  }), [pageHeight]);

  return (
    <View style={[styles.container, { backgroundColor: theme.surface }]}>
      {/* ═══════════════ HEADER ═══════════════ */}
      <Hero style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.headerBar}>
          <HeroBackButton onPress={() => goBack()} label="Back" />
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle} numberOfLines={1}>{title}</Text>
            <Text style={styles.headerSub} numberOfLines={1}>
              {`Para ${juzForPage(layout, currentPage)} · ${layout.totalPages} pages · Arabic`}
            </Text>
          </View>
          <View style={styles.iconTile}>
            <Ionicons name="book-outline" size={18} color="#fff" />
          </View>
        </View>
      </Hero>

      {/* ═══════════════ PAGES (one full page per screen) ═══════════════ */}
      <View
        style={{ flex: 1, paddingBottom: insets.bottom }}
        onLayout={(e) => {
          // Subtract the bottom inset so the page (and its border) stays above
          // the Android nav bar — otherwise the bottom border is clipped.
          const h = Math.round(e.nativeEvent.layout.height - insets.bottom);
          if (h > 0 && h !== pageHeight) setPageHeight(h);
          if (h > 0) setMeasured(true);
        }}
      >
        {measured ? (
          <FlatList
            ref={listRef}
            data={pageNumbers}
            keyExtractor={(p) => `pg-${p}`}
            renderItem={renderPage}
            getItemLayout={getItemLayout}
            initialScrollIndex={startPage - 1}
            onViewableItemsChanged={onViewableItemsChanged}
            viewabilityConfig={viewabilityConfig}
            showsVerticalScrollIndicator={false}
            pagingEnabled
            decelerationRate="fast"
            initialNumToRender={2}
            maxToRenderPerBatch={3}
            windowSize={5}
            removeClippedSubviews={false}
          />
        ) : (
          renderPage({ item: startPage })
        )}
      </View>
    </View>
  );
}

/* Decorative L-shaped corner motifs for a page border. */
function Corners({ tint }: { tint: string }) {
  return (
    <>
      <View pointerEvents="none" style={[styles.corner, styles.cTL, { borderColor: tint }]} />
      <View pointerEvents="none" style={[styles.corner, styles.cTR, { borderColor: tint }]} />
      <View pointerEvents="none" style={[styles.corner, styles.cBL, { borderColor: tint }]} />
      <View pointerEvents="none" style={[styles.corner, styles.cBR, { borderColor: tint }]} />
    </>
  );
}

/* Terracotta flourish (line · diamond · line). */
function Ornament({ tint }: { tint: string }) {
  return (
    <View style={styles.orn}>
      <View style={[styles.ornLine, { backgroundColor: tint + '33' }]} />
      <View style={[styles.ornDm, { backgroundColor: tint + '66' }]} />
      <View style={[styles.ornLine, { backgroundColor: tint + '33' }]} />
    </View>
  );
}

/** The rule under each line: one device pixel. */
const RULE = StyleSheet.hairlineWidth;

const styles = StyleSheet.create({
  container: { flex: 1 },

  /* Header */
  header: { paddingHorizontal: 16, paddingBottom: 16 },
  headerBar: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  // Decorative end tile (not a button): same 36 pt tile as the back button.
  iconTile: { width: 36, height: 36, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 19, fontWeight: '700', color: '#fff', letterSpacing: -0.3 },
  headerSub: { fontSize: 12, color: 'rgba(255,255,255,0.7)', marginTop: 2 },

  /* Full page */
  page: { width: SW, paddingHorizontal: PAGE_PAD_X, paddingVertical: PAGE_PAD_Y },
  pageNum: { fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'], textAlign: 'center', paddingTop: 6 },

  /* Ornamental page border */
  pageBorder: { flex: 1, borderWidth: 2.5, borderRadius: 10, padding: 4 },
  pageBorderInner: { flex: 1, borderWidth: 1.5, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 8 },
  corner: { position: 'absolute', width: 18, height: 18 },
  cTL: { top: 2, left: 2, borderTopWidth: 2.5, borderLeftWidth: 2.5, borderTopLeftRadius: 8 },
  cTR: { top: 2, right: 2, borderTopWidth: 2.5, borderRightWidth: 2.5, borderTopRightRadius: 8 },
  cBL: { bottom: 2, left: 2, borderBottomWidth: 2.5, borderLeftWidth: 2.5, borderBottomLeftRadius: 8 },
  cBR: { bottom: 2, right: 2, borderBottomWidth: 2.5, borderRightWidth: 2.5, borderBottomRightRadius: 8 },

  /* Standard page, as printed */
  printHeader: { height: HEADER_H, flexDirection: 'row', direction: 'ltr', alignItems: 'center', paddingHorizontal: 4, gap: 8 },
  // A one-line heading: the ayah count, the Bismillah and the name, left to right.
  headingLine: { flexDirection: 'row', direction: 'ltr', alignItems: 'center', justifyContent: 'space-between', width: '96%' },
  headingSide: { flex: 1, fontFamily: 'AlQalamQuran', color: '#fff', writingDirection: 'rtl' },
  headerSide: { flex: 1, fontFamily: 'AlQalamQuran', fontSize: 15, lineHeight: HEADER_H, writingDirection: 'rtl' },
  headerPage: { fontFamily: 'AlQalamQuran', fontSize: 18, lineHeight: HEADER_H, textAlign: 'center', minWidth: 40 },
  frameOuter: { flex: 1, borderWidth: FRAME_OUTER, padding: FRAME_GAP },
  // Not clipped: the tallest stacks of marks (الّٰٓـىٴِۡ, 33:4) may reach the rule above the first line.
  frameInner: { flex: 1, borderWidth: FRAME_INNER },
  slot: { justifyContent: 'center', paddingHorizontal: LINE_PAD },
  bodyCentered: { justifyContent: 'center' },
  lineWrap: { justifyContent: 'center', flexShrink: 1 },

  /* Surah banner */
  bannerWrap: { justifyContent: 'center', alignItems: 'center' },
  banner: { width: '86%', borderWidth: 1, alignItems: 'center', justifyContent: 'flex-start', overflow: 'visible' },
  bannerTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  bannerOrn: { height: 2, borderRadius: 1 },
  bannerArabic: { fontFamily: 'AlQalamQuran', fontSize: 20, color: '#fff', writingDirection: 'rtl', textAlign: 'center' },

  /* Opening pages */
  openBorder: { borderWidth: 4 },
  openBody: { flex: 1, justifyContent: 'center' },
  openCrown: { marginTop: 4, marginBottom: 6, borderRadius: 14, borderWidth: 1, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', gap: 3 },
  openCrownDeco: { fontSize: 16, lineHeight: 20, opacity: 0.85 },
  openCrownArabic: { fontFamily: 'AlQalamQuran', fontSize: 28, lineHeight: 40, color: '#fff', writingDirection: 'rtl', textAlign: 'center' },
  openCrownSub: { fontSize: 11, lineHeight: 15, color: 'rgba(255,255,255,0.8)', fontWeight: '500', letterSpacing: 0.3 },

  /* Ornament flourish */
  orn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 8 },
  ornLine: { width: 56, height: 1.5, borderRadius: 1 },
  ornDm: { width: 7, height: 7, borderRadius: 1, transform: [{ rotate: '45deg' }] },
});
