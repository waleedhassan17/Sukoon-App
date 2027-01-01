/**
 * Builds assets/content/daily-ayahs.json from tools/daily-ayah-refs.txt.
 *
 *   npx sucrase-node tools/build-daily-ayahs.ts      (needs /usr/bin/python3 with Pillow+raqm)
 *   npx sucrase-node tools/build-daily-ayahs.ts --offline   (the Arabic and widths only, from the
 *                                                  bundled Mushaf; names and translations kept)
 *
 * Quran text is never typed by hand: every verse comes verbatim from the same
 * sources the in-app reader shows (lib/quranService.ts):
 *   Arabic   the bundled Indo-Pak Mushaf (assets/mushaf/layout-16.json, quran.com
 *            text_indopak), as lib/mushafService ayahQuote gives it
 *   English  QuranEnc english_saheeh (Saheeh International) → cleanQuranEncTranslation
 *   Urdu     QuranEnc urdu_junagarhi (Muhammad Junagarhi)   → cleanQuranEncTranslation
 *   Names    alquran.cloud /surah englishName (the reader's surah list)
 * and each verse carries the width of each of its words in AlQalamQuran
 * (tools/measure-quran-words.py), so the widget can end a verse at a whole word.
 *
 * The scholar review recorded in the JSON is kept only while the verses are
 * unchanged: the same list, the same translations and the same letters in the
 * Arabic (lib/mushafService ayahSkeleton, so a change of script alone, as from
 * Uthmani to Indo-Pak on 2027-01-01, keeps it). Any other change resets it to
 * null, and the release checklist (docs/android-widget.md) blocks shipping
 * until it is filled in again.
 *
 * Also compares the verses that lib/staticVerses.ts carries (by consonant
 * skeleton, so harakat don't count) and reports any that are excerpts or
 * spelled differently. It never "fixes" them.
 */

import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { tokenizeIndoPak } from '../lib/indoPak';
import { ayahQuote, ayahSkeleton, splitWordSet } from '../lib/mushafService';
import { cleanQuranEncTranslation } from '../lib/quranText';
import { getStaticEmotionData, getStaticEmotionKeys } from '../lib/staticVerses';
import type { DailyAyah, DailyAyahFile } from '../lib/dailyAyah';

const ROOT = path.resolve(__dirname, '..');
const REFS = path.join(ROOT, 'tools/daily-ayah-refs.txt');
const OUT = path.join(ROOT, 'assets/content/daily-ayahs.json');

const QURANENC = 'https://quranenc.com/api/v1';

const SOURCE: DailyAyahFile['source'] = {
  arabic: 'the bundled Indo-Pak Mushaf (assets/mushaf/layout-16.json, quran.com text_indopak)',
  english: 'QuranEnc english_saheeh (Saheeh International)',
  urdu: 'QuranEnc urdu_junagarhi (Muhammad Junagarhi)',
  names: 'alquran.cloud surah list',
};
const ALQURAN = 'https://api.alquran.cloud/v1';

interface Ref { surah: number; ayah: number; line: number }

function readRefs(): Ref[] {
  const refs: Ref[] = [];
  fs.readFileSync(REFS, 'utf8').split('\n').forEach((raw, i) => {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) return;
    const m = /^(\d{1,3}):(\d{1,3})$/.exec(line);
    if (!m) throw new Error(`daily-ayah-refs.txt:${i + 1}: expected "surah:ayah", got "${line}"`);
    refs.push({ surah: Number(m[1]), ayah: Number(m[2]), line: i + 1 });
  });
  return refs;
}

async function getJson(url: string): Promise<any> {
  let last: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      last = e;
      await new Promise(r => setTimeout(r, 800 * 2 ** attempt));
    }
  }
  throw new Error(`${url}: ${String(last)}`);
}

async function surahMeta(): Promise<Map<number, { name: string; count: number }>> {
  const json = await getJson(`${ALQURAN}/surah`);
  const map = new Map<number, { name: string; count: number }>();
  for (const s of json.data) map.set(s.number, { name: s.englishName, count: s.numberOfAyahs });
  if (map.size !== 114) throw new Error(`surah list has ${map.size} entries`);
  return map;
}

type Fetched = Omit<DailyAyah, 'widths'>;

async function fetchAyah(ref: Ref, name: string): Promise<Fetched> {
  const key = `${ref.surah}:${ref.ayah}`;
  const [en, ur] = await Promise.all([
    getJson(`${QURANENC}/translation/aya/english_saheeh/${ref.surah}/${ref.ayah}`),
    getJson(`${QURANENC}/translation/aya/urdu_junagarhi/${ref.surah}/${ref.ayah}`),
  ]);
  for (const [label, r] of [['en', en], ['ur', ur]] as const) {
    if (String(r?.result?.sura) !== String(ref.surah) || String(r?.result?.aya) !== String(ref.ayah)) {
      throw new Error(`${key}: QuranEnc ${label} returned ${r?.result?.sura}:${r?.result?.aya}`);
    }
  }
  const out: Fetched = {
    surah: ref.surah,
    ayah: ref.ayah,
    surahName: name,
    arabic: ayahQuote(ref.surah, ref.ayah) || '',
    en: cleanQuranEncTranslation(en.result.translation),
    ur: cleanQuranEncTranslation(ur.result.translation),
  };
  if (!out.arabic || !out.en || !out.ur) throw new Error(`${key}: missing text`);
  return out;
}

/** Static (emotion screen) verses that are not the whole daily verse: excerpts, or other words. */
function compareStatic(ayahs: DailyAyah[]): string[] {
  const byKey = new Map(ayahs.map(a => [`${a.surah}:${a.ayah}`, a]));
  const notes: string[] = [];
  for (const emotion of getStaticEmotionKeys()) {
    for (const v of getStaticEmotionData(emotion)?.verses ?? []) {
      const a = byKey.get(`${v.surah}:${v.ayah}`);
      if (!a || v.arabic === a.arabic) continue;
      notes.push(`${emotion} ${v.surah}:${v.ayah}: ${ayahSkeleton(a.arabic).includes(ayahSkeleton(v.arabic))
        ? 'an excerpt of the verse'
        : 'different words from the verse'}`);
    }
  }
  return notes;
}

/** The words of a verse as lib/indoPak tokenizes them (a word written in pieces is one). */
function verseWords(arabic: string): string[] {
  return tokenizeIndoPak(arabic, splitWordSet()).filter((t) => t.kind === 'word').map((t) => t.text.trim());
}

/** Each verse with the advance of each of its words in AlQalamQuran (em), measured by HarfBuzz. */
function withWidths(fetched: Fetched[]): DailyAyah[] {
  const words = [...new Set(fetched.flatMap((a) => verseWords(a.arabic)))];
  const python = process.env.PYTHON || '/usr/bin/python3';
  const em: number[] = JSON.parse(execFileSync(python, [path.join(ROOT, 'tools/measure-quran-words.py')], {
    input: JSON.stringify(words),
    encoding: 'utf8',
  }));
  if (em.length !== words.length) throw new Error('measure-quran-words.py: wrong number of widths');
  const width = new Map(words.map((w, i) => [w, em[i]]));
  return fetched.map((a) => ({ ...a, widths: verseWords(a.arabic).map((w) => width.get(w)!) }));
}

/**
 * The same verses for a reviewer: the same list and translations, and Arabic with the same
 * letters (a change of script alone keeps the review; any change of words does not).
 */
function sameVerses(old: DailyAyah[], ayahs: DailyAyah[]): boolean {
  const key = (a: DailyAyah) => JSON.stringify([a.surah, a.ayah, a.surahName, a.en, a.ur, ayahSkeleton(a.arabic)]);
  return old.length === ayahs.length && old.every((a, i) => key(a) === key(ayahs[i]));
}

async function main() {
  const refs = readRefs();
  const seen = new Set<string>();
  for (const r of refs) {
    const k = `${r.surah}:${r.ayah}`;
    if (seen.has(k)) throw new Error(`daily-ayah-refs.txt:${r.line}: ${k} is listed twice`);
    seen.add(k);
  }

  let fetched: Fetched[] = new Array(refs.length);
  if (process.argv.includes('--offline')) {
    // The Arabic and its widths again (the Mushaf text or the tokenizer changed), the names and
    // translations as the file has them: only for the same list of verses.
    const old: DailyAyahFile = JSON.parse(fs.readFileSync(OUT, 'utf8'));
    const keys = (xs: { surah: number; ayah: number }[]) => xs.map((x) => `${x.surah}:${x.ayah}`).join(',');
    if (keys(old.ayahs) !== keys(refs)) throw new Error('--offline: daily-ayah-refs.txt is not the list in the file');
    fetched = old.ayahs.map(({ widths: _widths, ...a }) => ({ ...a, arabic: ayahQuote(a.surah, a.ayah) || '' }));
    if (fetched.some((a) => !a.arabic)) throw new Error('--offline: an ayah is missing from the Mushaf');
  } else {
    const meta = await surahMeta();
    for (const r of refs) {
      const m = meta.get(r.surah);
      if (!m || r.ayah < 1 || r.ayah > m.count) {
        throw new Error(`daily-ayah-refs.txt:${r.line}: ${r.surah}:${r.ayah} does not exist`);
      }
    }
    let next = 0;
    const worker = async () => {
      while (next < refs.length) {
        const i = next++;
        fetched[i] = await fetchAyah(refs[i], meta.get(refs[i].surah)!.name);
        process.stdout.write('.');
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    process.stdout.write('\n');
  }
  const ayahs = withWidths(fetched);

  let review: DailyAyahFile['review'] = { by: null, at: null };
  if (fs.existsSync(OUT)) {
    const old: DailyAyahFile = JSON.parse(fs.readFileSync(OUT, 'utf8'));
    if (sameVerses(old.ayahs, ayahs)) {
      review = old.review;
      if (review.by && old.source.arabic !== SOURCE.arabic) {
        // The reviewer approved these verses in another script: say so beside the approval.
        const d = new Date();
        const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        review = { ...review, note: `Approved with the Arabic from ${old.source.arabic}. On ${today} the Arabic `
          + `became ${SOURCE.arabic}: the same letters, verses and translations.` };
      }
    } else if (old.review?.by) {
      console.warn('Verses changed: the scholar review is reset and must be redone.');
    }
  }

  const file: DailyAyahFile = {
    source: SOURCE,
    review,
    ayahs,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(file, null, 2) + '\n');
  console.log(`Wrote ${ayahs.length} verses to ${path.relative(ROOT, OUT)}`);

  const notes = compareStatic(ayahs);
  console.log(notes.length
    ? `staticVerses check (emotion screen; for your review, left as is):\n  ${notes.join('\n  ')}`
    : 'staticVerses check: every shared verse is the whole daily verse.');
  const longest = [...ayahs].sort((a, b) => b.arabic.length - a.arabic.length).slice(0, 5);
  console.log('Longest (trimmed with … on small widgets):',
    longest.map(a => `${a.surah}:${a.ayah} (${a.arabic.length})`).join(', '));
}

main().catch(e => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
