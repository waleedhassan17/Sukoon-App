#!/usr/bin/env python3
"""
Print the Daily Ayah list for a scholar's review, in the app's own fonts:

    python3 tools/daily-ayah-review.py ../Sukoon-Daily-Ayah-Review.pdf

The verses come from assets/content/daily-ayahs.json, as the app shows them:
the Arabic in AlQalamQuran (the font of the Quran reader, the Home card and the
Daily Ayah widget) and the Urdu in Jameel Noori Nastaleeq. The English is set
in Noto Sans, because the app's English follows the phone's own font. Every
verse has boxes to tick and room for notes; the last page is the sign-off.

Standard library only. Needs Google Chrome (or CHROME=/path), which renders
the page and prints it to an A4 PDF with the fonts embedded.
"""

import html
import json
import os
import shutil
import subprocess
import sys
import tempfile
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONTS = os.path.join(ROOT, 'assets', 'fonts')
LIST = os.path.join(ROOT, 'assets', 'content', 'daily-ayahs.json')
e = html.escape


def page(ayahs: list) -> str:
    cards = []
    for i, a in enumerate(ayahs, 1):
        cards.append(f"""
<section class="verse">
  <header>
    <span class="no">{i}</span>
    <span class="ref">Surah {e(a['surahName'])} &nbsp;·&nbsp; {a['surah']}:{a['ayah']}</span>
    <span class="link">quran.com/{a['surah']}/{a['ayah']}</span>
  </header>
  <p class="ar" dir="rtl" lang="ar">{e(a['arabic'])}</p>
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
    <b>Arabic</b><span>quran.com, Uthmani text</span>
    <b>English</b><span>Saheeh International (QuranEnc)</span>
    <b>Urdu</b><span>Maulana Muhammad Junagarhi (QuranEnc)</span>
    <b>Fonts</b><span>The ones the app uses: Al Qalam Quran for the Arabic, Jameel Noori Nastaleeq for the Urdu</span>
  </div>
  <p>The text was copied automatically from these sources, never typed by hand, and is printed here exactly as the app shows it. In the small widget a long verse may be cut short with "…"; the full verse is always one tap away in the app's Quran reader.</p>

  <h2>Please check</h2>
  <ol>
    <li>That the Arabic text of each verse is correct and complete.</li>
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
