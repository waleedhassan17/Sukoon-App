/**
 * quran.com's page data for the printed Indo-Pak editions the bundled Mushaf layouts follow:
 * mushaf 6 "Indopak 15 lines" and mushaf 7 "Indopak 16 lines" (api.qurancdn.com, qdc). Every
 * word with its text_indopak, verse, page and line. Shared by tools/fix-mushaf-lines.ts and
 * tools/build-indopak-split-words.ts.
 *
 * Pages are cached in $QURANCOM_PAGES (default /dev/shm/qcp) as m<id>/p<page>.json.
 */
import fs from 'fs';
import path from 'path';

export interface QcWord {
  loc: string; // surah:ayah:word
  key: string; // surah:ayah
  page: number;
  line: number;
  type: string; // 'word' or 'end' (the ayah number)
  text: string;
}

const CACHE = process.env.QURANCOM_PAGES || '/dev/shm/qcp';

async function qcPage(mushaf: number, page: number): Promise<any> {
  const file = path.join(CACHE, `m${mushaf}`, `p${page}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const url =
    `https://api.qurancdn.com/api/qdc/verses/by_page/${page}?mushaf=${mushaf}&words=true` +
    '&word_fields=text_indopak,line_number,page_number,location&per_page=all';
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64)' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(data));
      return data;
    } catch (e) {
      if (attempt >= 4) throw new Error(`mushaf ${mushaf} page ${page}: ${e}`);
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

/**
 * Every word of an edition in reading order. A page lists whole verses, so a verse that runs
 * onto the next page brings words from it: each page keeps only its own words, and every word
 * must then appear exactly once.
 */
export async function qcWords(mushaf: number, pages: number): Promise<QcWord[]> {
  const out: QcWord[] = [];
  const seen = new Set<string>();
  for (let p = 1; p <= pages; p++) {
    const data = await qcPage(mushaf, p);
    for (const v of data.verses) {
      for (const w of v.words) {
        if (w.page_number !== p) continue;
        if (seen.has(w.location)) throw new Error(`${w.location} listed twice`);
        seen.add(w.location);
        out.push({
          loc: w.location,
          key: v.verse_key,
          page: p,
          line: w.line_number,
          type: w.char_type_name,
          text: w.text_indopak ?? w.text ?? '',
        });
      }
    }
  }
  return out;
}
