/**
 * The bundled 15- and 16-line Mushaf layouts, as corrected against quran.com's data for the
 * same printed editions by tools/fix-mushaf-lines.ts: page structure, para start pages, a
 * Bismillah for every surah that opens with one, and lines that begin where print begins them.
 */
import layout15 from '../assets/mushaf/layout-15.json';
import layout16 from '../assets/mushaf/layout-16.json';
import { juzForPage, type MushafLayout } from '../lib/mushafService';
import { JUZ_LIST } from '../lib/juzData';
import { PRINT_BREAKS } from '../tools/printBreaks';

const editions: [number, MushafLayout][] = [[15, layout15 as MushafLayout], [16, layout16 as MushafLayout]];

/** First page of each para: the first verse of the para is the first text on it (Indo-Pak paras). */
const PARA_PAGES: Record<number, number[]> = {
  15: [1, 22, 42, 62, 82, 102, 122, 142, 162, 182, 202, 222, 242, 262, 282, 302, 322, 342, 362, 382,
    402, 422, 442, 462, 482, 502, 522, 542, 562, 586],
  16: [1, 20, 38, 56, 74, 92, 110, 128, 146, 164, 182, 200, 218, 236, 254, 272, 290, 308, 326, 344,
    362, 380, 398, 416, 434, 452, 470, 488, 508, 528],
};

const SIGN_START = /^[\u0615\u06D6-\u06DB\u06E9\uE01A-\uE022]/;

describe.each(editions)('%i-line layout', (lines, layout) => {
  it('has full pages: every page but the first two and the last has all its lines', () => {
    expect(layout.linesPerPage).toBe(lines);
    for (let p = 3; p < layout.totalPages; p++) {
      expect([p, layout.pages[String(p)].length]).toEqual([p, lines]);
    }
  });

  it('starts each para on its page, the edition\'s rhythm of 20 / 18 pages', () => {
    expect(layout.juzPages).toEqual(PARA_PAGES[lines]);
    const step = lines === 15 ? 20 : 18;
    const last = lines === 15 ? 29 : 27;
    for (let j = 2; j < last; j++) expect(layout.juzPages[j] - layout.juzPages[j - 1]).toBe(step);
    expect(juzForPage(layout, layout.juzPages[2])).toBe(3);
    expect(juzForPage(layout, layout.juzPages[2] - 1)).toBe(2);
  });

  it('opens each para\'s page with the para\'s first verse (Indo-Pak paras, lib/juzData.ts)', () => {
    // The verse of the first word on every page: surah from the banners, ayah from the numbers.
    const firstVerse: Record<number, string> = {};
    let surah = 0;
    let ayah = 0;
    for (let p = 1; p <= layout.totalPages; p++) {
      for (const r of layout.pages[String(p)]) {
        if (r.t === 's') { surah = r.n!; ayah = 0; continue; }
        if (r.t !== 'a') continue;
        for (const tok of (r.w || '').split(' ').filter(Boolean)) {
          if (!firstVerse[p] && /[\u0621-\u064A]/.test(tok)) firstVerse[p] = `${surah}:${ayah + 1}`;
          const digits = tok.replace(/[^\u0660-\u0669]/g, '');
          if (digits && digits === tok.replace(/[\u200B\u200F\uFEFF]/g, '')) {
            ayah = Number([...digits].map((d) => d.charCodeAt(0) - 0x0660).join(''));
          }
        }
      }
    }
    JUZ_LIST.forEach((j, i) => {
      expect([j.number, firstVerse[layout.juzPages[i]]]).toEqual([j.number, `${j.startSurah}:${j.startAyah}`]);
    });
  });

  it('gives all 114 surahs a banner; the 15-line a Bismillah row to every surah but 1 and 9', () => {
    const banners: number[] = [];
    const rowAfter: number[] = [];
    for (let p = 1; p <= layout.totalPages; p++) {
      const rows = layout.pages[String(p)];
      rows.forEach((r, i) => {
        if (r.t !== 's') return;
        banners.push(r.n!);
        if (rows[i + 1]?.t === 'b') rowAfter.push(r.n!);
      });
    }
    expect(banners).toEqual(Array.from({ length: 114 }, (_, i) => i + 1));
    // The 16-line edition gives most surahs a one-line heading (the banner then carries the
    // Bismillah, lib/mushafService.ts bannerHasBismillah); 32 have a Bismillah line of their own.
    if (lines === 15) expect(rowAfter).toEqual(banners.filter((n) => n !== 1 && n !== 9));
    else expect(rowAfter.length).toBe(32);
    expect(rowAfter).not.toContain(1);
    expect(rowAfter).not.toContain(9);
  });

  it('never starts a line with a stop sign or an ayah number', () => {
    const starts: string[] = [];
    for (let p = 1; p <= layout.totalPages; p++) {
      layout.pages[String(p)].forEach((r, i) => {
        if (r.t !== 'a') return;
        const first = (r.w || '').split(' ').filter(Boolean)[0];
        if (SIGN_START.test(first)) starts.push(`p${p} r${i + 1} sign`);
        if (/^[\u0660-\u0669]+$/.test(first)) starts.push(`p${p} r${i + 1} number`);
      });
    }
    // quran.com's 15-line edition opens p472 r2 with 40:41's number; the print ends r1 with it.
    expect(starts).toEqual([]);
  });
});

describe('fixed against quran.com\'s editions (tools/fix-mushaf-lines.ts)', () => {
  const row = (layout: MushafLayout, p: number, r: number) => layout.pages[String(p)][r - 1].w || '';

  it('15-line: Al-Baqara 2:183–2:186 no longer break a word late (page 28)', () => {
    // Before the fix, lines in this block began with the ayah number of the verse before.
    for (let r = 1; r <= 15; r++) expect(row(layout15 as MushafLayout, 28, r)).not.toMatch(/^[\u0660-\u0669]/);
  });

  it('16-line: surahs 79 and 80 have their Bismillah rows (pages 529, 530)', () => {
    for (const p of [529, 530]) {
      const rows = (layout16 as MushafLayout).pages[String(p)];
      const s = rows.findIndex((r) => r.t === 's');
      expect(rows[s + 1].t).toBe('b');
    }
  });
});

describe.each(editions)('%i-line sajdah signs', (lines) => {
  it('mark the 14 Hanafi sajdahs and the Shafi\'i one at 22:77, 96:19 included', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { surahAyahs } = require('../lib/mushafService');
    const keys: string[] = [];
    for (let s = 1; s <= 114; s++) {
      for (const a of surahAyahs(s, lines)) if (a.tokens.some((t: { text: string }) => t.text.includes('\u06E9'))) keys.push(`${s}:${a.n}`);
    }
    expect(keys).toEqual([
      '7:206', '13:15', '16:50', '17:109', '19:58', '22:18', '22:77', '25:60',
      '27:26', '32:15', '38:24', '41:38', '53:62', '84:21', '96:19',
    ]);
  });
});

describe('line breaks as printed (tools/printBreaks.ts)', () => {
  const layouts: Record<number, MushafLayout> = { 15: layout15 as MushafLayout, 16: layout16 as MushafLayout };
  const LETTERS_DIGITS = /[\u0621-\u063A\u0641-\u064A\u066E\u066F\u0671-\u06D3\u06D5\u0660-\u0669]/g;
  const letters = (s: string) => (s.match(LETTERS_DIGITS) || []).join('');

  it.each(PRINT_BREAKS)('$lines-line p$page r$row ($key) breaks where the print does', (f) => {
    const rows = layouts[f.lines].pages[String(f.page)];
    const a = (rows[f.row - 1].w || '').split(' ').filter(Boolean);
    const b = (rows[f.row].w || '').split(' ').filter(Boolean);
    const word = letters(f.up ?? f.down ?? '');
    if (f.head) {
      // The line ends with the first letter of the next line's first word, alone.
      expect(letters(a[a.length - 1])).toBe(f.head);
      expect(letters(b[0]).startsWith(f.head)).toBe(false);
    } else if (f.up) {
      expect(letters(a[a.length - 1])).toBe(word);
      expect(letters(b[0])).not.toBe(word);
    } else {
      expect(letters(b[0])).toBe(word);
      expect(letters(a[a.length - 1])).not.toBe(word);
    }
  });

  it.each(editions)('%i-line: a line ends with a detached وَ or فَ only where the print does (16-line 2:254, 2:255, 3:129)', (lines, layout) => {
    const ends: string[] = [];
    for (let p = 1; p <= layout.totalPages; p++) {
      layout.pages[String(p)].forEach((r, i) => {
        if (r.t !== 'a') return;
        const parts = (r.w || '').split(' ').filter(Boolean);
        if (/^[\u0648\u0641][\u064E\u0651]*$/.test(parts[parts.length - 1])) ends.push(`p${p} r${i + 1}`);
      });
    }
    // 2:254 وَّ | لَا and 2:255 وَ | لَا (PRINT_BREAKS head), 3:129 وَ | يُعَذِّبُ.
    expect(ends).toEqual(lines === 16 ? ['p38 r7', 'p38 r12', 'p60 r8'] : []);
  });
});
