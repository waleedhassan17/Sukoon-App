#!/usr/bin/env python3
"""
Print the Daily Ayah list for a scholar's review, in the app's own fonts:

    python3 tools/daily-ayah-review.py ../Sukoon-Daily-Ayah-Review.pdf

The verses come from assets/content/daily-ayahs.json, as the app shows them:
the Arabic (the Indo-Pak text of the bundled Mushaf) in AlQalamQuran, the font
of the Quran reader, the share card and the Daily Ayah widget, and the Urdu in
Jameel Noori Nastaleeq. The Arabic's stop signs are drawn as the app draws them
(components/quran/QuranLine.tsx Sign): each in a box of its own after its word,
from assets/mushaf/metrics.json, the words split by the app's own tokenizer
(lib/indoPak.ts, run with Node). As plain text a browser, like Android, would
set each sign on the next word. The English is set
in Noto Sans, because the app's English follows the phone's own font. Every
verse has boxes to tick and room for notes; the last page is the sign-off.

Standard library only. Needs Node (the app's node_modules) and Google Chrome (or
CHROME=/path), which renders the page and prints it to an A4 PDF with the fonts
embedded.
"""

import html
import json
import math
import os
import shutil
import subprocess
import sys
import unicodedata
import tempfile
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONTS = os.path.join(ROOT, 'assets', 'fonts')
LIST = os.path.join(ROOT, 'assets', 'content', 'daily-ayahs.json')
METRICS = json.load(open(os.path.join(ROOT, 'assets', 'mushaf', 'metrics.json'), encoding='utf-8'))
e = html.escape

# components/quran/QuranLine.tsx: signs are drawn this much larger, stacked this far apart, and
# ز ص ق clipped to their letter with this margin.
SIGN_SCALE = METRICS['signScale']
SIGN_PAD = METRICS['signPad']
SPACE = METRICS['space']
STACK_GAP = 0.05
CLIP_MARGIN = 0.03
U = 1000  # SVG units per em of the text


def tokens_of(texts: list) -> list:
    """Each text's tokens, [[kind, text], ...], from the app's own tokenizer (lib/indoPak.ts)."""
    js = ("const {tokenizeIndoPak}=require('./lib/indoPak');const {splitWordSet}=require('./lib/mushafService');"
          "const a=JSON.parse(require('fs').readFileSync(0,'utf8'));"
          "process.stdout.write(JSON.stringify(a.map(t=>tokenizeIndoPak(t,splitWordSet()).map(x=>[x.kind,x.text]))));")
    out = subprocess.check_output(['node', '-r', 'sucrase/register', '-e', js], cwd=ROOT,
                                  input=json.dumps(texts).encode('utf-8'))
    return json.loads(out)


def sign_svg(text: str) -> str:
    """A sign as the app draws it: its ink centred in a box its width, a space's gap on the right,
    the box's bottom on the baseline; signs written together stacked, the first on top."""
    m = [METRICS['signs'].get(ch, [SPACE, -0.6, 0.45, 0.4, 0.9]) for ch in text]
    ink = SIGN_SCALE * max(x1 - x0 for _, x0, x1, _, _ in m) + 2 * SIGN_PAD
    placed, floor = [], -math.inf
    for ch, (_, x0, x1, bottom, top) in reversed(list(zip(text, m))):
        base = max(((bottom + top) / 2) * (1 - SIGN_SCALE), floor - bottom * SIGN_SCALE)
        placed.insert(0, (ch, base, x0, x1, bottom, top))
        floor = base + top * SIGN_SCALE + STACK_GAP
    height = max(b + t * SIGN_SCALE for _, b, _, _, _, t in placed) + CLIP_MARGIN
    w, h, centre = (ink + SPACE) * U, height * U, ink / 2 * U
    parts = []
    for i, (ch, base, x0, x1, bottom, top) in enumerate(placed):
        adv = METRICS['signs'].get(ch, [SPACE])[0]
        # The metrics were measured right to left, as Android draws the signs. A combining sign
        # (bidi NSM) is set so in Chrome too, x then being the right end of its advance; the
        # private-use signs, left-to-right characters, draw the same set left to right from x.
        rtl = unicodedata.bidirectional(ch) == 'NSM'
        x = centre - ((x0 + x1) / 2 - (adv if rtl else 0)) * SIGN_SCALE * U
        y = h - base * U
        glyph = (f'<text x="{x:.0f}" y="{y:.0f}" font-size="{SIGN_SCALE * U:.0f}" '
                 f'style="direction:{"rtl" if rtl else "ltr"};unicode-bidi:normal">&#x20;{e(ch)}</text>')
        if ch in METRICS['clip']:
            half = ((x1 - x0) / 2 + CLIP_MARGIN) * SIGN_SCALE * U
            y0 = y - (top + CLIP_MARGIN) * SIGN_SCALE * U
            y1 = y - (bottom - CLIP_MARGIN) * SIGN_SCALE * U
            parts.append(f'<clipPath id="c{id(placed)}{i}"><rect x="{centre - half:.0f}" y="{y0:.0f}" '
                         f'width="{2 * half:.0f}" height="{y1 - y0:.0f}"/></clipPath>'
                         f'<g clip-path="url(#c{id(placed)}{i})">{glyph}</g>')
        else:
            parts.append(glyph)
    return (f'<svg class="sg" viewBox="0 0 {w:.0f} {h:.0f}" style="width:{w / U:.3f}em;height:{h / U:.3f}em">'
            + ''.join(parts) + '</svg>')


def arabic_html(tokens: list) -> str:
    """Words (a word written in pieces kept on one line), each with the signs after it."""
    groups = []
    for kind, text in tokens:
        if kind == 'word' or not groups:
            groups.append(e(text.strip()) if kind == 'word' else '')
        if kind == 'sign':
            groups[-1] += sign_svg(text)
        elif kind == 'ayah':
            groups[-1] += e(text)
    return ' '.join(f'<span class="w">{g}</span>' for g in groups)


def page(ayahs: list) -> str:
    cards = []
    arabic = tokens_of([a['arabic'] for a in ayahs])
    for i, a in enumerate(ayahs, 1):
        cards.append(f"""
<section class="verse">
  <header>
    <span class="no">{i}</span>
    <span class="ref">Surah {e(a['surahName'])} &nbsp;·&nbsp; {a['surah']}:{a['ayah']}</span>
    <span class="link">quran.com/{a['surah']}/{a['ayah']}</span>
  </header>
  <p class="ar" dir="rtl" lang="ar">{arabic_html(arabic[i - 1])}</p>
  <p class="en" lang="en">{e(a['en'])}</p>
  <p class="ur" dir="rtl" lang="ur">{e(a['ur'])}</p>
  <div class="mark">
    <span class="box">☐</span> Approved &nbsp;&nbsp; <span class="box">☐</span> Needs a change &nbsp;&nbsp; <span class="box">☐</span> Remove from the list
    <div class="notes">Notes:</div>
  </div>
</section>""")

    n = len(ayahs)
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<title>Sukoon — Daily Ayah list for review</title>
<style>
@font-face {{ font-family: AlQalam; src: url('file://{FONTS}/AlQalamQuran.ttf'); }}
@font-face {{ font-family: Nastaliq; src: url('file://{FONTS}/JameelNooriNastaleeq.ttf'); }}
@page {{ size: A4; margin: 16mm 15mm 16mm 15mm; }}
* {{ box-sizing: border-box; }}
body {{ font-family: 'Noto Sans', 'DejaVu Sans', Arial, sans-serif; color: #1b1f1c; font-size: 10.5pt; line-height: 1.45; margin: 0; }}
h1 {{ font-size: 20pt; color: #1F3621; margin: 0 0 2mm; }}
h2 {{ font-size: 12pt; color: #1F3621; margin: 6mm 0 2mm; }}
.sub {{ color: #5b665e; margin: 0 0 5mm; }}
.intro p, .intro li {{ margin: 0 0 1.6mm; }}
.intro ol {{ padding-left: 5mm; margin: 0; }}
.urdu-note {{ font-family: Nastaliq, serif; font-size: 14pt; line-height: 2.1; direction: rtl; text-align: right; background: #f3f6f2; border-radius: 3mm; padding: 3mm 5mm; margin-top: 4mm; }}
.facts {{ display: grid; grid-template-columns: 34mm 1fr; gap: 1mm 4mm; margin: 2mm 0; }}
.facts b {{ color: #1F3621; }}
.verse {{ border: 0.3mm solid #cfd8d0; border-radius: 3mm; padding: 3.5mm 5mm 3mm; margin: 0 0 5mm; break-inside: avoid; }}
.verse header {{ display: flex; align-items: baseline; gap: 3mm; border-bottom: 0.2mm solid #e2e8e3; padding-bottom: 1.8mm; margin-bottom: 2mm; }}
.no {{ background: #1F3621; color: #fff; border-radius: 2mm; min-width: 8mm; text-align: center; font-weight: 700; padding: 0.4mm 1.5mm; }}
.ref {{ font-weight: 700; color: #1F3621; }}
.link {{ margin-left: auto; color: #6b766e; font-size: 9pt; }}
.ar {{ font-family: AlQalam, serif; font-size: 20pt; line-height: 2.05; text-align: right; margin: 1mm 0 2mm; }}
.ar .w {{ white-space: nowrap; }}
.ar .sg {{ overflow: visible; fill: currentColor; font-family: AlQalam; }}
.en {{ margin: 0 0 2mm; }}
.ur {{ font-family: Nastaliq, serif; font-size: 14pt; line-height: 2.15; text-align: right; margin: 0 0 2mm; }}
.mark {{ border-top: 0.2mm dashed #cfd8d0; padding-top: 2mm; font-size: 9.5pt; color: #2d3530; }}
.box {{ font-size: 12pt; }}
.notes {{ margin-top: 2mm; height: 9mm; border-bottom: 0.2mm solid #cfd8d0; color: #6b766e; }}
.signoff {{ break-before: page; }}
.signoff .line {{ display: grid; grid-template-columns: 45mm 1fr; align-items: end; margin: 7mm 0; }}
.signoff .line span:last-child {{ border-bottom: 0.3mm solid #7d887f; height: 7mm; }}
.choices p {{ margin: 3mm 0; font-size: 11pt; }}
</style></head><body>

<div class="intro">
  <h1>Sukoon — Daily Ayah list for review</h1>
  <p class="sub">{n} verses · prepared {date.today().strftime('%d %B %Y')}</p>

  <h2>What this list is</h2>
  <p>The Sukoon app shows one verse a day, on its Home screen and in its home-screen widget. Day 1 shows verse 1, day 2 shows verse 2, and so on, then the list starts again. The verses were chosen from those most often cited for hope, mercy, du'a, gratitude, patience, trust in Allah and remembrance, keeping only verses that read well on their own.</p>
  <div class="facts">
    <b>Arabic</b><span>The Indo-Pak text, as printed in Pakistan: the app's bundled Mushaf (quran.com text_indopak), with its stop signs</span>
    <b>English</b><span>Saheeh International (QuranEnc)</span>
    <b>Urdu</b><span>Maulana Muhammad Junagarhi (QuranEnc)</span>
    <b>Fonts</b><span>The ones the app uses: Al Qalam Quran for the Arabic, Jameel Noori Nastaleeq for the Urdu</span>
  </div>
  <p>The text was copied automatically from these sources, never typed by hand, and is printed here exactly as the app shows it. The home-screen widget can show only plain text, so it shows the words without the stop signs, and in a small widget a long verse may end after a whole word with "…"; the full verse is always one tap away in the app's Quran reader.</p>

  <h2>Please check</h2>
  <ol>
    <li>That the Arabic text of each verse is correct and complete, with its stop signs in the right places.</li>
    <li>That the English and Urdu translations are correct for that verse.</li>
    <li>That the verse is suitable to show on its own, as a daily verse, without its surrounding verses.</li>
    <li>That the surah and verse number are right.</li>
  </ol>
  <p>Tick one box under each verse and write any note beside it. Please sign the last page.</p>

  <div class="urdu-note">براہِ کرم ہر آیت کا عربی متن، انگریزی ترجمہ (صحیح انٹرنیشنل) اور اردو ترجمہ (مولانا محمد جوناگڑھی) دیکھ کر بتائیں کہ یہ درست ہیں اور روزانہ کی ایک آیت کے طور پر اکیلے دکھانے کے لیے موزوں ہیں۔ ہر آیت کے نیچے ایک خانے پر نشان لگائیں، ضرورت ہو تو نوٹ لکھیں، اور آخری صفحے پر دستخط فرمائیں۔</div>
</div>

<h2 style="break-before: page; margin-top: 0">The verses, in the order they are shown</h2>
{''.join(cards)}

<div class="signoff">
  <h1>Reviewer's sign-off</h1>
  <p class="sub">Sukoon — Daily Ayah list, {n} verses</p>
  <div class="choices">
    <p><span class="box">☐</span> Approved as it is</p>
    <p><span class="box">☐</span> Approved, with the changes noted under the verses</p>
    <p><span class="box">☐</span> Not approved</p>
  </div>
  <div class="line"><span>Reviewer's name</span><span></span></div>
  <div class="line"><span>Qualification / institution</span><span></span></div>
  <div class="line"><span>Date</span><span></span></div>
  <div class="line"><span>Signature</span><span></span></div>
  <div class="line"><span>General notes</span><span></span></div>
  <div class="line"><span></span><span></span></div>
</div>
</body></html>"""


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    out = os.path.abspath(sys.argv[1])
    chrome = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium')
    if not chrome:
        sys.exit('Google Chrome not found; set CHROME=/path/to/chrome')

    ayahs = json.load(open(LIST, encoding='utf-8'))['ayahs']
    with tempfile.TemporaryDirectory() as tmp:
        doc = os.path.join(tmp, 'review.html')
        with open(doc, 'w', encoding='utf-8') as f:
            f.write(page(ayahs))
        subprocess.run(
            [chrome, '--headless=new', '--disable-gpu', '--no-first-run',
             f'--user-data-dir={os.path.join(tmp, "profile")}', '--allow-file-access-from-files',
             '--no-pdf-header-footer', '--virtual-time-budget=15000', f'--print-to-pdf={out}', f'file://{doc}'],
            check=True, timeout=180, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print(f'{out}: {len(ayahs)} verses')


if __name__ == '__main__':
    main()
