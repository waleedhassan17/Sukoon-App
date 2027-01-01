#!/usr/bin/env python3
"""
Advance widths of words in AlQalamQuran, in em: a JSON list of strings on stdin, a JSON list
of numbers on stdout, in the same order.

    echo '["بِسۡمِ"]' | /usr/bin/python3 tools/measure-quran-words.py

Pillow with raqm shapes with HarfBuzz, as Android does, so these are the widths the phone
draws. tools/build-daily-ayahs.ts uses it for the Daily Ayah widget's line budget.
"""
import json
import os
import sys

from PIL import ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT = os.path.join(ROOT, 'assets/fonts/AlQalamQuran.ttf')
SIZE = 1000

F = ImageFont.truetype(FONT, SIZE, layout_engine=ImageFont.Layout.RAQM)
words = json.load(sys.stdin)
json.dump([round(F.getlength(w, direction='rtl') / SIZE, 3) for w in words], sys.stdout)
