/**
 * The Mushaf line (components/quran/QuranLine.tsx) and what it knows about AlQalamQuran
 * (assets/mushaf/metrics.json, measured by tools/build-quran-metrics.py).
 */
import layout15 from '../assets/mushaf/layout-15.json';
import layout16 from '../assets/mushaf/layout-16.json';
import splitJson from '../assets/mushaf/indopak-split-words.json';
import metrics from '../assets/mushaf/metrics.json';
import { mushafTokenRows, tokenHash } from '../tools/quranTokens';
import { lineUnits, mushafFontSize, openingPageSize } from '../components/quran/QuranLine';
import { tokenizeIndoPak } from '../lib/indoPak';

const split = new Set(splitJson.splitWords);
const layouts = { 15: layout15, 16: layout16 } as const;
const M = metrics as unknown as {
  tokens: Record<string, string>;
  pages: Record<string, number[]>;
  floor: Record<string, number>;
  signs: Record<string, number[]>;
  pads: Record<string, number[]>;
};

describe('metrics.json', () => {
  it.each([15, 16] as const)('%i-line: measured from the layout and tokenizer as they are now', (lines) => {
    // If this fails, run: /usr/bin/python3 tools/build-quran-metrics.py
    expect(tokenHash(mushafTokenRows(layouts[lines], split))).toBe(M.tokens[String(lines)]);
  });

  it.each([15, 16] as const)('%i-line: a width for every page, and the median as the floor', (lines) => {
    const pages = M.pages[String(lines)];
    expect(pages.length).toBe(layouts[lines].totalPages);
    expect(pages.every((w) => w > 5 && w < 30)).toBe(true);
    const sorted = [...pages].sort((a, b) => a - b);
    expect(M.floor[String(lines)]).toBe(sorted[Math.floor(sorted.length / 2)]);
  });

  it('has the ink of every stop sign the text uses', () => {
    const used = new Set<string>();
    for (const lines of [15, 16] as const) {
      for (const [, toks] of mushafTokenRows(layouts[lines], split)) {
        for (const [kind, text] of toks) if (kind === 's') for (const ch of text) used.add(ch);
      }
    }
    expect([...used].filter((ch) => !M.signs[ch])).toEqual([]);
    for (const ch of used) {
      const [, left, right, bottom, top] = M.signs[ch];
      expect(right).toBeGreaterThan(left);
      expect(top).toBeGreaterThan(bottom);
    }
  });
});

describe('lineUnits', () => {
  it('puts a sign that ends an ayah above its number, and leaves other signs between words', () => {
    const toks = tokenizeIndoPak('\u0641\u064E \u06D9 \u0661\u0662 \u0642\u064E \u0615 \u0628\u0650');
    expect(lineUnits(toks)).toEqual([
      { kind: 'word', text: '\u0641\u064E' },
      { kind: 'ayah', n: 12, sign: '\u06D9' },
      { kind: 'word', text: '\u0642\u064E' },
      { kind: 'sign', text: '\u0615' },
      { kind: 'word', text: '\u0628\u0650' },
    ]);
  });
});

describe('font size', () => {
  it('fills the width with the widest line, never taller than the lines allow', () => {
    for (const lines of [15, 16] as const) {
      for (let p = 3; p <= layouts[lines].totalPages; p += 37) {
        const width = 355;
        const fs = mushafFontSize(lines, p, width, 2000);
        const widest = Math.max(M.pages[String(lines)][p - 1], M.floor[String(lines)]);
        expect(fs * widest).toBeLessThanOrEqual(width * 0.98 + 1e-6);
        expect(mushafFontSize(lines, p, width, 300)).toBeLessThanOrEqual(300 / (lines * 1.8) + 1e-6);
      }
    }
  });

  it('gives most pages one size: those narrower than the median share it', () => {
    const median = (355 * 0.98) / M.floor['15'];
    let same = 0;
    for (let p = 3; p < 610; p++) if (Math.abs(mushafFontSize(15, p, 355, 2000) - median) < 1e-9) same++;
    expect(same).toBeGreaterThanOrEqual(303);
  });

  it('sets the opening pages larger, in a block no wider than the page', () => {
    for (const lines of [15, 16] as const) {
      for (const p of [1, 2]) {
        const open = openingPageSize(lines, p, 352, 520, 8);
        expect(open.width).toBeLessThanOrEqual(352);
        expect(open.fontSize).toBeGreaterThan(mushafFontSize(lines, 3, 352, 2000) * 0.99);
        expect(open.fontSize * 8 * 2.02).toBeLessThanOrEqual(520 + 1e-6);
      }
    }
  });
});

describe('signs drawn with a stray contour (U+E01A-E01C)', () => {
  const clip = (M as unknown as { clip: string[] }).clip;
  const signs = (M as unknown as { signs: Record<string, number[]> }).signs;

  it('are measured from the letter alone and drawn clipped to it', () => {
    expect(clip).toEqual(['\uE01A', '\uE01B', '\uE01C']);
    // The stray ح lies at x -0.30..-0.18 em; the letters start at or right of their advance.
    for (const ch of clip) expect(signs[ch][1]).toBeGreaterThanOrEqual(0);
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'components/quran/QuranLine.tsx'), 'utf8');
    expect(src).toContain("overflow: 'hidden'");
    expect(src).toContain('CLIPPED.has(ch)');
  });
});

describe('the phone\'s font-size setting', () => {
  const read = (p: string) => require('fs').readFileSync(require('path').join(__dirname, '..', p), 'utf8') as string;
  it('never scales a Mushaf Text on its own (every size there is computed)', () => {
    for (const file of ['components/quran/QuranLine.tsx', 'app/quran/mushaf.tsx']) {
      const src = read(file);
      const texts = (src.match(/<Text\b/g) || []).length;
      const fixed = (src.match(/allowFontScaling=\{false\}/g) || []).length;
      // mushaf.tsx's header (outside the page) may scale: its two Texts are the only ones left.
      expect(texts - fixed).toBe(file.endsWith('mushaf.tsx') ? 2 : 0);
    }
  });
  it('is applied by QuranText itself, with the boxes sized to match', () => {
    const src = read('components/quran/QuranText.tsx');
    expect(src).toContain('allowFontScaling={false}');
    expect(src).toContain('PixelRatio.getFontScale()');
  });
});
