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
