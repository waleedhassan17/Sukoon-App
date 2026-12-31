#!/usr/bin/env python3
"""
Builds assets/mushaf/metrics.json: what the Mushaf view (components/quran/QuranLine.tsx)
needs to know about AlQalamQuran to set printed-style lines without measuring on the phone.

    /usr/bin/python3 tools/build-quran-metrics.py      (Pillow with raqm, i.e. HarfBuzz)

Android shapes with HarfBuzz too, so these numbers are the phone's. All sizes are in em.

- signs:   each character of the stop-sign tokens, written on a space as QuranLine draws it:
           [advance, ink left, ink right, ink bottom, ink top] (x from the start of the advance,
           y up from the baseline). A sign's ink lies outside its advance (0.1-0.5 em to the
           left), so the view gives it a box of its own the size of its ink. AlQalamQuran draws
           signs written together (ۛۚ, ۖۚ) on top of each other; QuranLine stacks them, the first
           on top, as quran.com's font for this text does.
- pads:    words whose ink reaches past their advance by more than the room a word always has
           (half the least gap): [spaces to add on the right, dots to add on the left]. Android
           clips a Text's ink at its box, so the box is widened with invisible padding.
- pages:   per layout, per page, the width in em of the page's widest line at the least gap
           (a sign just before an ayah number sits above its circle, as printed):
           the font size that fills the page is (page width) / (this).
- floor:   per layout, the median of those widths: the narrowest a page is set for.
- tokens:  per layout, the sha1 of the tokens measured (tools/quranTokens.ts). Run this again
           whenever the layouts, the split-word list or lib/indoPak.ts change; a test fails until then.
"""
import json, math, os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT = os.path.join(ROOT, 'assets/fonts/AlQalamQuran.ttf')
OUT = os.path.join(ROOT, 'assets/mushaf/metrics.json')

# Shared with components/quran/QuranLine.tsx (checked by __tests__/quranLine.test.ts).
GAP = 0.25        # least gap between two tokens
SIGN_PAD = 0.06   # room on each side of a sign's ink
SIGN_SCALE = 1.3  # signs are drawn this much larger than the text (the font's are mark-sized)
MARKER = 1.0      # width of the ayah-number box
SPACE = 0.099     # AlQalamQuran's space
DOT = 0.278       # AlQalamQuran's full stop, the invisible left padding (it doesn't join)
EDGE_RIGHT = 3    # spaces before the first word of a line (outside the line)
EDGE_LEFT = 2     # dots after the last word of a line (outside the line)

UPEM_SIZE = 1000
F = ImageFont.truetype(FONT, UPEM_SIZE, layout_engine=ImageFont.Layout.RAQM)


def em(v):
    return round(v / UPEM_SIZE, 4)


def measure(text):
    """Advance and the ink's left/right in em. Pillow's box always contains the advance too,
    which is exact for ink that reaches past it (all a word's overhang needs)."""
    adv = F.getlength(text, direction='rtl')
    x0, _, x1, _ = F.getbbox(text, direction='rtl', anchor='ls')
    return em(adv), em(x0), em(x1)


INK_SIZE = 400
FI = ImageFont.truetype(FONT, INK_SIZE, layout_engine=ImageFont.Layout.RAQM)


def ink(text):
    """Exact ink of `text` from its pixels: [advance, left, right, bottom, top] in em, x from
    the start of the advance, y up from the baseline. A sign's ink lies wholly outside its
    advance, which Pillow's box would hide."""
    img = Image.new('L', (INK_SIZE * 5, INK_SIZE * 4), 0)
    X, Y = INK_SIZE * 2, INK_SIZE * 3
    ImageDraw.Draw(img).text((X, Y), text, font=FI, fill=255, direction='rtl', anchor='ls')
    l, t, r, b = img.getbbox()
    k = lambda v: round(v / INK_SIZE, 4)
    return [k(FI.getlength(text, direction='rtl')), k(l - X), k(r - X), k(Y - b), k(Y - t)]


def main():
    tokens = json.loads(subprocess.check_output(
        ['npx', 'sucrase-node', 'tools/dump-quran-tokens.ts'], cwd=ROOT,
        env={**os.environ, 'TMPDIR': os.environ.get('TMPDIR', '/dev/shm')}))
    token_hash = tokens.pop('hash')

    words, signs = {}, {}
    for rows in tokens.values():
        for _, toks in rows:
            for kind, text in toks:
                if kind == 'w' and text not in words:
                    words[text] = measure(text)
                elif kind == 's':
                    for ch in text:
                        if ch not in signs:
                            signs[ch] = ink(' ' + ch)

    room = GAP / 2
    pads = {}
    edge_r, edge_l = EDGE_RIGHT * SPACE, EDGE_LEFT * DOT
    worst_r = worst_l = 0.0
    for w, (adv, x0, x1) in words.items():
        over_r, over_l = max(0.0, x1 - adv), max(0.0, -x0)
        worst_r, worst_l = max(worst_r, over_r), max(worst_l, over_l)
        r = math.ceil(max(0.0, over_r - room) / SPACE - 1e-9)
        l = math.ceil(max(0.0, over_l - room) / DOT - 1e-9)
        if r or l:
            pads[w] = [r, l]
    if worst_r > edge_r or worst_l > edge_l:
        sys.exit(f'edge padding too small: ink reaches {worst_r:.3f} em right, {worst_l:.3f} em left')

    def width(kind, text):
        if kind == 'w':
            adv = words[text][0]
            r, l = pads.get(text, (0, 0))
            return adv + r * SPACE + l * DOT
        if kind == 's':
            # Signs written together are stacked, one above the other (see QuranLine).
            return SIGN_SCALE * max(signs[ch][2] - signs[ch][1] for ch in text) + 2 * SIGN_PAD
        return MARKER

    def line_width(toks):
        # A sign right before an ayah number is printed above the ayah's circle (QuranLine
        # draws them as one box), so it adds no width of its own unless it is the wider.
        units, i = [], 0
        while i < len(toks):
            k, t = toks[i]
            if k == 's' and i + 1 < len(toks) and toks[i + 1][0] == 'a':
                units.append(max(MARKER, width('s', t)))
                i += 2
                continue
            units.append(width(k, t))
            i += 1
        return sum(units) + GAP * max(0, len(units) - 1)

    pages = {}
    for lines, rows in tokens.items():
        widest = {}
        for page, toks in rows:
            w = line_width(toks)
            widest[page] = max(widest.get(page, 0.0), w)
        pages[lines] = [round(widest.get(p, 0.0), 3) for p in range(1, max(widest) + 1)]

    meta = {
        'font': {'file': 'assets/fonts/AlQalamQuran.ttf', 'bytes': os.path.getsize(FONT)},
        'gap': GAP, 'signPad': SIGN_PAD, 'signScale': SIGN_SCALE, 'marker': MARKER, 'space': SPACE, 'dot': DOT,
        'edgeRight': EDGE_RIGHT, 'edgeLeft': EDGE_LEFT,
        # sha1 of the tokens measured (tools/quranTokens.ts): a test checks it against the
        # layouts and tokenizer as they are, so the metrics can't go stale unnoticed.
        'tokens': token_hash,
    }
    # Pages whose widest line is narrower than the median are set at the median's size, so
    # most pages share one font size (QuranLine.mushafFontSize).
    floor = {k: round(sorted(v)[len(v) // 2], 3) for k, v in pages.items()}
    out = {**meta, 'signs': {s: list(v) for s, v in sorted(signs.items())},
           'pads': dict(sorted(pads.items())), 'pages': pages, 'floor': floor}
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
    for lines, ws in pages.items():
        s = sorted(ws)
        print(f'{lines}-line: widest line per page {s[0]:.2f}..{s[-1]:.2f} em, median {s[len(s)//2]:.2f}, p95 {s[int(.95*len(s))]:.2f}')
    print(f'{len(words)} words, {len(pads)} padded, {len(signs)} sign tokens; worst overhang {worst_r:.3f} em right, {worst_l:.3f} em left')


if __name__ == '__main__':
    main()
