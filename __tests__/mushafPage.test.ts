/**
 * What the Mushaf screen (app/quran/mushaf.tsx) takes from lib/mushafService.ts to draw a page:
 * tokens per row, the Bismillah, and where a banner must carry the Bismillah itself.
 */
import layout15 from '../assets/mushaf/layout-15.json';
import layout16 from '../assets/mushaf/layout-16.json';
import {
  bannerHasBismillah,
  bismillahTokens,
  getLayout,
  pageTokens,
  type MushafLayout,
} from '../lib/mushafService';

const editions: [number, MushafLayout][] = [[15, layout15 as MushafLayout], [16, layout16 as MushafLayout]];

describe.each(editions)('%i-line pages', (lines, layout) => {
  it('show a Bismillah for every surah but Al-Fatiha and At-Tawbah: a row, or in the banner', () => {
    const banners: number[] = [];
    const withBismillah: number[] = [];
    for (let p = 1; p <= layout.totalPages; p++) {
      const rows = layout.pages[String(p)];
      rows.forEach((r, i) => {
        if (r.t !== 's') return;
        banners.push(r.n!);
        const inBanner = bannerHasBismillah(rows, i);
        if (rows[i + 1]?.t === 'b' || inBanner) withBismillah.push(r.n!);
        if (inBanner) expect(rows[i + 1]?.t).not.toBe('b');
      });
    }
    expect(withBismillah).toEqual(banners.filter((n) => n !== 1 && n !== 9));
  });

  it('are tokenized once, one list per row, words only on text rows', () => {
    for (const p of [1, 4, 262, layout.totalPages]) {
      const rows = layout.pages[String(p)];
      const toks = pageTokens(getLayout(lines), p);
      expect(toks.length).toBe(rows.length);
      rows.forEach((r, i) => expect(toks[i].length > 0).toBe(r.t === 'a'));
      expect(pageTokens(getLayout(lines), p)).toBe(toks);
    }
  });
});

describe('bismillahTokens', () => {
  it('is the Mushaf\'s own 1:1, without its ayah number', () => {
    const toks = bismillahTokens();
    expect(toks.map((t) => t.kind)).toEqual(['word', 'word', 'word', 'word']);
    const first = getLayout(16).pages['1'].find((r) => r.t === 'a')!.w!;
    expect(first.startsWith(toks.map((t) => t.text).join(' ').replace(/\u0652/g, '\u06E1'))).toBe(true);
  });
});

describe('page sizing and labels', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'app/quran/mushaf.tsx'), 'utf8') as string;

  it('gives a banner the height of a row, with the Bismillah too, from the page font size', () => {
    expect(src).not.toMatch(/BANNER_PX|BANNER_BISMILLAH_PX|units\[idx\]/);
    expect(src).toContain('const rowH = ROW_EM * fs;');
    // Each row an equal slot of the page, as printed: a one-line heading is one line.
    expect(src).toContain('const slots = Math.max(linesPerPage, rows.length);');
    expect(src).toContain('{ height: slotH, borderColor');
  });

  it('opens at the start page with every page in the list, so the reader can turn back', () => {
    expect(src).toContain('Array.from({ length: layout.totalPages }, (_, i) => i + 1)');
    expect(src).toContain('initialScrollIndex={startPage - 1}');
    expect(src).toContain('getItemLayout={getItemLayout}');
  });

  it('labels a page with the surah it begins in', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { buildPageSurahMap } = require('../lib/mushafService');
    const m16 = buildPageSurahMap(getLayout(16));
    expect(m16[45]).toBe(2); // opens with the end of Al-Baqarah; Aal-i-Imraan begins on it
    expect(m16[46]).toBe(3);
    expect(m16[1]).toBe(1);
  });
});

describe('opening pages (1 and 2)', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'app/quran/mushaf.tsx'), 'utf8') as string;
  it('give every line of the crown a set height, so the text block is sized for the room left', () => {
    for (const style of ['openCrownDeco', 'openCrownArabic', 'openCrownSub']) {
      expect(src).toMatch(new RegExp(`${style}: \\{[^}]*lineHeight: \\d+`));
    }
    expect(src).toContain('OPENING_CROWN = 4 + 6 + 2 * 1 + 2 * 12 + 2 * 20 + 40 + 15 + 3 * 3;');
    expect(src).toMatch(/openCrown: \{ marginTop: 4, marginBottom: 6, [^}]*borderWidth: 1, paddingVertical: 12,[^}]*gap: 3 \}/);
  });
});
