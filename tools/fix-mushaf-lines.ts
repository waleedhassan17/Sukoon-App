/**
 * Corrects the line breaks, missing Bismillah rows and para start pages of the bundled Mushaf
 * layouts (assets/mushaf/layout-15.json, layout-16.json) against quran.com's page data for the
 * same printed editions: mushaf 6 "Indopak 15 lines" and mushaf 7 "Indopak 16 lines".
 *
 * Our layouts come from the QUL databases. An audit (2026-12-31) found blocks of lines in each
 * that break one word late: the first line of a block holds one word too many, every line after
 * it starts one word late, and the short last line of a surah takes up the difference. Inside
 * those blocks lines begin with the previous ayah's number (impossible in print) and pages end
 * on a stray word; quran.com's lines agree with its second 16-line edition (QPC Nastaleeq,
 * mushaf 15) on every line of those blocks. Elsewhere a few single lines differ where quran.com
 * is the one in error (wrong ayah numbers on its pages), so only the blocks below are rebuilt.
 *
 * Every word keeps its exact text: the tool only moves line breaks. It matches our tokens to
 * quran.com's words by their letters and digits, checks that the two texts are the same
 * throughout, and checks the result (no line starting with an ayah number or a stop sign, the
 * word sequence unchanged, every page with its number of lines).
 *
 * One sign is added where quran.com's word data leaves it out but its verse text, its sajdah
 * list and the printed Mushaf have it: the sajdah sign ۩ of 96:19 (SIGNS_ADDED). Six rukūʿ
 * signs are put where its ruku numbers and the print have them (RUKU_ADDED, RUKU_REMOVED), and
 * one letter back on its word (LETTER_MOVED, 5:7).
 *
 * A few line breaks are wrong in quran.com's lines and ours alike: they are moved to where the
 * printed edition has them (PRINT_BREAKS), one word at a time, checked against scans of the
 * printed Mushafs.
 *
 * Run: TMPDIR=/dev/shm npx sucrase-node tools/fix-mushaf-lines.ts [--write]
 * quran.com pages are cached in $QURANCOM_PAGES (default /dev/shm/qcp) as m<id>/p<page>.json.
 */
import fs from 'fs';
import path from 'path';
import { qcWords } from './qurancomPages';
import { PRINT_BREAKS } from './printBreaks';
import { JUZ_LIST } from '../lib/juzData';

interface Row { t: 's' | 'b' | 'a'; n?: number; c?: number; w?: string }
interface Layout { linesPerPage: number; totalPages: number; name: string; juzPages: number[]; pages: Record<string, Row[]> }

const ROOT = path.join(__dirname, '..');
const WRITE = process.argv.includes('--write');

const EDITIONS = [
  {
    lines: 15,
    mushaf: 6,
    // [first page, first row] .. [last page, last row], rows counted from 1 on the page.
    // p559 r9-10: our source ends r9 a word early (65:10's قَدۡ); quran.com and the print agree.
    blocks: [[[27, 9], [49, 15]], [[177, 11], [186, 15]], [[254, 8], [255, 4]], [[559, 9], [559, 10]]],
  },
  {
    lines: 16,
    mushaf: 7,
    blocks: [[[5, 8], [5, 9]], [[25, 7], [45, 3]], [[160, 3], [168, 11]], [[229, 6], [230, 1]]],
  },
];

/**
 * Signs quran.com's word list leaves out. 96:19 is a sajdah (wajib in Hanafi fiqh, marked in
 * every Indo-Pak Mushaf): quran.com's verse text ends it with ۩ and its sajdah list has it, but
 * the word data, from which the layouts come, has only the rukūʿ sign. The ۩ goes before the
 * ayah number, after the rukūʿ sign, as at 7:206 and 53:62. The stop signs of 22:18 (ط, before
 * its ۩, as at 84:21) and 24:17 (ج) are printed over the ayah's circle in the Taj 16-line
 * Mushaf (its pages 302 and 318) and missing from the word data.
 */
const SIGNS_ADDED = [
  { key: '96:19', sign: '\u06E9' },
  { key: '22:18', sign: '\u0615' },
  { key: '24:17', sign: '\u06DA' },
];

/**
 * A word whose last letter quran.com's Indo-Pak text writes at the start of the next word
 * (5:7 وَاذۡكُرُوۡ انِعۡمَةَ for وَاذۡكُرُوۡا نِعۡمَةَ): its own Uthmani text, its other fields and
 * the printed Mushaf have the alif on the first word. Corrected in quran.com's words and in
 * ours before they are matched, so the check of the text holds.
 */
const LETTER_MOVED = [{ key: '5:7', word: 'وَاذْکُرُوْ', next: 'انِعْمَةَ', letter: 'ا' }];

/**
 * Rukūʿ signs (ع, U+E022) quran.com's word data leaves out (4:33, 6:20, 33:40, 59:17, 95:8,
 * the end of a surah) or puts at the wrong ayah (56:40 for 56:38). Its verses' ruku numbers
 * and the printed Mushaf have them at these ayahs. The sign is written on the ayah's last word,
 * before its number, as everywhere in the source.
 */
const RUKU = '\uE022';
const RUKU_ADDED = ['4:33', '6:20', '33:40', '56:38', '59:17', '95:8'];
const RUKU_REMOVED = ['56:40'];

/** The first verse of each para in the Indo-Pak Mushaf (named after its first words). */
const PARA_STARTS = JUZ_LIST.map((j) => `${j.startSurah}:${j.startAyah}`);

const LETTER = /[\u0621-\u063A\u0641-\u064A\u066E\u066F\u0671-\u06D3\u06D5]/;
const DIGIT = /[\u0660-\u0669\u06F0-\u06F9]/;
const HIZB = '\u06DE';
const SIGN_START = /^[\u0615\u06D6-\u06DB\u06E9\uE01A-\uE022]/;

/** A token's letters and digits (digits as ASCII): what both sources must agree on. */
function skeleton(s: string): string {
  let out = '';
  for (const ch of s) {
    if (LETTER.test(ch)) out += ch;
    else if (DIGIT.test(ch)) out += String((ch.codePointAt(0)! & 0xf) % 10);
  }
  return out;
}

/** A word's first letter with its marks (وَّ of وَّلَا). */
function headOf(word: string): string {
  return word.match(/^.[\u064B-\u065F\u0670\u06D6-\u06ED]*/u)?.[0] ?? '';
}

function fail(msg: string): never {
  console.error(`FAILED: ${msg}`);
  process.exit(1);
}

async function fix(ed: (typeof EDITIONS)[number]) {
  const file = path.join(ROOT, 'assets', 'mushaf', `layout-${ed.lines}.json`);
  const layout: Layout = JSON.parse(fs.readFileSync(file, 'utf8'));
  const N = layout.totalPages;
  const qc = await qcWords(ed.mushaf, N);
  console.log(`\n${ed.lines}-line: ${N} pages; quran.com mushaf ${ed.mushaf}: ${qc.length} words`);

  // ── 0. A letter written on the wrong word, in both texts ──
  for (const { key, word, next, letter } of LETTER_MOVED) {
    const i = qc.findIndex((w, k) => w.key === key && w.text === word && qc[k + 1]?.text === next);
    if (i >= 0) {
      qc[i] = { ...qc[i], text: word + letter };
      qc[i + 1] = { ...qc[i + 1], text: next.slice(letter.length) };
    }
    const rows = Object.values(layout.pages).flat().filter((r) => r.t === 'a');
    const at = rows.findIndex((r) => (r.w || '').split(' ').includes(word));
    if (at < 0) {
      if (!rows.some((r) => (r.w || '').split(' ').includes(word + letter))) fail(`${key}: «${word}» not found`);
      console.log(`  ${key}: «${word + letter}» already whole`);
      continue;
    }
    // The next word is later on the same row or first on the next.
    const here = (rows[at].w || '').split(' ');
    const w = here.indexOf(word);
    const there = w + 1 < here.length ? here : (rows[at + 1].w || '').split(' ');
    const n = there === here ? w + 1 : there.findIndex(Boolean);
    if (there[n] !== next) fail(`${key}: «${next}» does not follow «${word}»`);
    here[w] = word + letter;
    there[n] = next.slice(letter.length);
    rows[at].w = here.join(' ');
    if (there !== here) rows[at + 1].w = there.join(' ');
    console.log(`  ${key}: «${word}${letter}» «${next.slice(letter.length)}» (the ${letter} moved back)`);
  }

  // ── 1. Our tokens, in reading order ──
  type Tok = { page: number; row: number; text: string; qc: number };
  const toks: Tok[] = [];
  for (let p = 1; p <= N; p++) {
    layout.pages[String(p)].forEach((r, row) => {
      if (r.t !== 'a') return;
      for (const text of (r.w || '').split(' ')) if (text) toks.push({ page: p, row, text, qc: -1 });
    });
  }

  // ── 2. Match by letters: both texts must be the same ──
  const qcOf: number[] = []; // skeleton char → quran.com word
  let qcSkel = '';
  qc.forEach((w, i) => {
    const s = skeleton(w.text);
    qcSkel += s;
    for (let k = 0; k < s.length; k++) qcOf.push(i);
  });
  let pos = 0;
  for (const t of toks) {
    const s = skeleton(t.text);
    if (!s) continue;
    if (qcSkel.slice(pos, pos + s.length) !== s) {
      fail(`text differs at p${t.page} row ${t.row + 1} «${t.text}» vs quran.com «${qc[qcOf[pos]]?.text}» (${qc[qcOf[pos]]?.loc})`);
    }
    const first = qc[qcOf[pos]];
    const last = qc[qcOf[pos + s.length - 1]];
    if (first.page !== last.page || first.line !== last.line) fail(`«${t.text}» spans two quran.com lines`);
    t.qc = qcOf[pos];
    pos += s.length;
  }
  if (pos !== qcSkel.length) fail(`quran.com has ${qcSkel.length - pos} more letters`);
  // Tokens without letters (signs, lone marks) go with the word before; ۞ with the word after.
  for (let i = 0; i < toks.length; i++) {
    if (toks[i].qc >= 0 || toks[i].text.includes(HIZB)) continue;
    toks[i].qc = toks[i - 1].qc;
  }
  for (let i = toks.length - 1; i >= 0; i--) if (toks[i].qc < 0) toks[i].qc = toks[i + 1].qc;
  console.log(`  text identical: ${toks.length} tokens matched`);

  // ── 3. Missing Bismillah rows: quran.com leaves two lines for the heading, we have one ──
  const added: number[] = [];
  for (let p = 1; p <= N; p++) {
    const rows = layout.pages[String(p)];
    if (rows.length !== layout.linesPerPage - 1) continue;
    const used = new Set(qc.filter((w) => w.page === p).map((w) => w.line));
    rows.forEach((r, i) => {
      if (r.t !== 's' || rows[i + 1]?.t === 'b' || r.n === 1 || r.n === 9) return;
      const qcLine = i + 1; // quran.com line of the banner, if the rows before match
      if (!used.has(qcLine) && !used.has(qcLine + 1) && used.has(qcLine + 2)) added.push(p);
    });
  }
  for (const p of added) {
    const rows = layout.pages[String(p)];
    const i = rows.findIndex((r, k) => r.t === 's' && rows[k + 1]?.t !== 'b');
    rows.splice(i + 1, 0, { t: 'b' });
    for (const t of toks) if (t.page === p && t.row > i) t.row++;
  }
  console.log(`  Bismillah rows added: ${added.length ? added.map((p) => `p${p}`).join(', ') : 'none'}`);

  // ── 4. Where quran.com breaks each line: its lines on a page, in order, are our ayah rows ──
  // On a few pages quran.com numbers its lines wrongly (it skips the surah heading and merges
  // two lines into one); words there keep their place, and no listed block may touch them.
  const target = new Map<number, [number, number]>(); // quran.com page*100+line → [page, row]
  const unreliable: number[] = [];
  for (let p = 1; p <= N; p++) {
    const rows = layout.pages[String(p)];
    const ayahRows = rows.map((r, i) => (r.t === 'a' ? i : -1)).filter((i) => i >= 0);
    const qcLines = [...new Set(qc.filter((w) => w.page === p).map((w) => w.line))].sort((a, b) => a - b);
    if (qcLines.length !== ayahRows.length) {
      unreliable.push(p);
      continue;
    }
    qcLines.forEach((line, k) => target.set(p * 100 + line, [p, ayahRows[k]]));
  }
  console.log(`  pages where quran.com's line numbers are wrong (left as they are): ${unreliable.join(', ') || 'none'}`);
  for (const [[p0], [p1]] of ed.blocks) {
    if (unreliable.some((p) => p >= p0 && p <= p1)) fail(`block p${p0}..p${p1} touches a page quran.com numbers wrongly`);
  }

  // ── 5. Rebuild the rows inside the listed blocks only ──
  const order = (p: number, row: number) => p * 100 + row;
  const inBlock = (p: number, row: number) =>
    ed.blocks.some(([[p0, r0], [p1, r1]]) => order(p, row) >= order(p0, r0 - 1) && order(p, row) <= order(p1, r1 - 1));
  const newText = new Map<number, string[]>(); // order(page,row) → tokens
  const diffRows: number[] = [];
  const oldText = new Map<number, string[]>();
  for (const t of toks) {
    const w = qc[t.qc];
    const [p, row] = target.get(w.page * 100 + w.line) ?? [t.page, t.row];
    const k = order(p, row);
    if (!newText.has(k)) newText.set(k, []);
    newText.get(k)!.push(t.text);
    const ko = order(t.page, t.row);
    if (!oldText.has(ko)) oldText.set(ko, []);
    oldText.get(ko)!.push(t.text);
  }
  // quran.com's lines, corrected where the print breaks a word away from them (PRINT_BREAKS).
  const prints = PRINT_BREAKS.filter((f) => f.lines === ed.lines);
  for (const f of prints) {
    const a = newText.get(order(f.page, f.row - 1));
    const b = newText.get(order(f.page, f.row));
    const word = skeleton(f.up ?? f.down ?? '');
    if (!a || !b) fail(`p${f.page} r${f.row} (${f.key}): quran.com has no such two lines`);
    if (f.head) {
      // Our lines hold the word whole (وَّلَا) or in its two pieces already, both on this line.
      const h = headOf(b[0]);
      if (skeleton(h) !== f.head) fail(`p${f.page} r${f.row} (${f.key}): the next line does not start with «${f.head}»`);
      if (h === b[0]) a.push(b.shift()!);
      else { a.push(h); b[0] = b[0].slice(h.length); }
    } else if (f.up && skeleton(b[0]) === word) a.push(b.shift()!);
    else if (f.down && skeleton(a[a.length - 1]) === word) b.unshift(a.pop()!);
    else fail(`p${f.page} r${f.row} (${f.key}): quran.com's lines do not break at «${f.up ?? f.down}»`);
  }
  for (const k of new Set([...newText.keys(), ...oldText.keys()])) {
    if ((newText.get(k) || []).join(' ') !== (oldText.get(k) || []).join(' ')) diffRows.push(k);
  }
  diffRows.sort((a, b) => a - b);

  // Group differing rows into runs of consecutive ayah rows.
  const allAyah: number[] = [];
  for (let p = 1; p <= N; p++) layout.pages[String(p)].forEach((r, i) => r.t === 'a' && allAyah.push(order(p, i)));
  const idx = new Map(allAyah.map((k, i) => [k, i]));
  const runs: number[][] = [];
  for (const k of diffRows) {
    const last = runs[runs.length - 1];
    if (last && idx.get(k)! === idx.get(last[last.length - 1])! + 1) last.push(k);
    else runs.push([k]);
  }
  const fmt = (k: number) => `p${Math.floor(k / 100)} r${(k % 100) + 1}`;
  let applied = 0;
  for (const run of runs) {
    const a = run[0];
    const b = run[run.length - 1];
    const listed = run.every((k) => inBlock(Math.floor(k / 100), k % 100));
    console.log(`  ${listed ? 'REBUILT' : 'kept   '} ${fmt(a)} → ${fmt(b)}: ${run.length} line(s)`);
    if (!listed) {
      const show = (m: Map<number, string[]>) => run.map((k) => (m.get(k) || []).join(' ')).join('  ‖  ');
      console.log(`           ours:      ${show(oldText)}`);
      console.log(`           quran.com: ${show(newText)}`);
      continue;
    }
    for (const k of run) {
      const row = layout.pages[String(Math.floor(k / 100))][k % 100];
      row.w = (newText.get(k) || []).join(' ');
      applied++;
    }
  }
  // A line a print break moves a word into or out of differs from quran.com's for that reason.
  const moved = new Set(prints.flatMap((f) => [order(f.page, f.row - 1), order(f.page, f.row)]));
  for (const [[p0, r0], [p1, r1]] of ed.blocks) {
    // Either the whole block is one run of differing lines, or (a second run) none of it differs.
    const exact = runs.some((run) => run[0] === order(p0, r0 - 1) && run[run.length - 1] === order(p1, r1 - 1));
    const done = !diffRows.some((k) => k >= order(p0, r0 - 1) && k <= order(p1, r1 - 1) && !moved.has(k));
    if (!exact && !done) fail(`listed block p${p0} r${r0} → p${p1} r${r1} is not exactly one run of differing lines`);
    if (done) console.log(`  block p${p0} r${r0} → p${p1} r${r1}: already as quran.com`);
  }
  console.log(`  lines rebuilt: ${applied}`);

  // ── 6. Para start pages, from where each para's first word is ──
  const juzPages = PARA_STARTS.map((key, j) => {
    const w = qc.find((x) => x.key === key);
    if (!w) fail(`para ${j + 1}: ${key} not found`);
    const firstLine = Math.min(...qc.filter((x) => x.page === w.page).map((x) => x.line));
    if (w.line !== firstLine) console.log(`  note: para ${j + 1} (${key}) starts on p${w.page} line ${w.line}, after a heading`);
    return w.page;
  });
  juzPages.forEach((p, j) => {
    if (layout.juzPages[j] !== p) console.log(`  para ${j + 1}: page ${layout.juzPages[j]} → ${p}`);
  });
  layout.juzPages = juzPages;

  // ── 7. A stop sign the source glues to the first word of a line (ۙفَدَمۡدَمَ, 91:14) ends the
  //       line before, as printed: the renderer would otherwise draw it at the line's start.
  let prev: Row | null = null;
  for (let p = 1; p <= N; p++) {
    for (const r of layout.pages[String(p)]) {
      if (r.t !== 'a') { prev = null; continue; }
      const m = (r.w || '').match(/^([\u0615\u06D6-\u06DB\u06E9\uE01A-\uE022]+)(?=[\u0621-\u06D3])/);
      if (m && prev) {
        prev.w = `${prev.w} ${m[1]}`;
        r.w = (r.w || '').slice(m[1].length);
        console.log(`  sign moved to the end of the line before: p${p} «${m[1]}» (${r.w.split(' ')[0]})`);
      }
      prev = r;
    }
  }

  // ── 7b. Line breaks as printed, where quran.com's and ours are a word off (PRINT_BREAKS) ──
  for (const f of prints) {
    const rows = layout.pages[String(f.page)];
    const [ra, rb] = [rows[f.row - 1], rows[f.row]];
    const where = `p${f.page} r${f.row}-${f.row + 1} (${f.key})`;
    if (ra?.t !== 'a' || rb?.t !== 'a') fail(`${where}: not two lines of text`);
    const pa = (ra.w || '').split(' ');
    const pb = (rb.w || '').split(' ');
    const word = skeleton(f.up ?? f.down ?? '');
    const lastA = skeleton(pa[pa.length - 1]);
    const firstB = skeleton(pb[0]);
    if (f.head) {
      // Already: this line ends with the letter alone, and the next starts with the rest (لَا).
      if (lastA === f.head && skeleton(headOf(pb[0])) !== f.head) { console.log(`  as printed already: ${where}`); continue; }
      const h = headOf(pb[0]);
      if (skeleton(h) !== f.head || h === pb[0]) fail(`${where}: the next line does not start with a word that starts with «${f.head}»`);
      pa.push(h);
      pb[0] = pb[0].slice(h.length);
      ra.w = pa.join(' ');
      rb.w = pb.join(' ');
      console.log(`  as printed: ${where}, «${h}» up`);
      continue;
    }
    if (f.up) {
      if (lastA === word && firstB !== word) { console.log(`  as printed already: ${where}`); continue; }
      if (firstB !== word) fail(`${where}: the next line does not start with «${f.up}»`);
      pa.push(pb.shift()!);
    } else {
      if (firstB === word && lastA !== word) { console.log(`  as printed already: ${where}`); continue; }
      if (lastA !== word) fail(`${where}: the line does not end with «${f.down}»`);
      pb.unshift(pa.pop()!);
    }
    if (!pb.some(Boolean)) fail(`${where}: the next line would be empty`);
    ra.w = pa.join(' ');
    rb.w = pb.join(' ');
    console.log(`  as printed: ${where}, one word ${f.up ? 'up' : 'down'}`);
  }

  // ── 8. Checks ──
  const after: string[] = [];
  let startsBad = 0;
  for (let p = 1; p <= N; p++) {
    const rows = layout.pages[String(p)];
    if (p > 2 && p < N && rows.length !== layout.linesPerPage) fail(`p${p} has ${rows.length} rows`);
    rows.forEach((r, i) => {
      if (r.t !== 'a') return;
      const parts = (r.w || '').split(' ').filter(Boolean);
      after.push(...parts);
      if (SIGN_START.test(parts[0])) {
        startsBad++;
        console.log(`  line starts with a stop sign: p${p} r${i + 1} «${parts.slice(0, 2).join(' ')}»`);
      } else if (/^[\u0660-\u0669]+$/.test(parts[0])) {
        // An ayah number can open a line only where the edition prints it so.
        const same = (newText.get(order(p, i)) || []).join(' ') === (r.w || '').trim();
        if (!same) startsBad++;
        console.log(`  line starts with an ayah number${same ? ', as quran.com prints it' : ''}: p${p} r${i + 1} «${parts.slice(0, 2).join(' ')}»`);
      }
    });
  }
  const joined = (a: string[]) => a.join('').replace(/ /g, '');
  if (joined(after) !== joined(toks.map((t) => t.text))) fail('the text changed');
  if (startsBad) fail(`${startsBad} line(s) start with an ayah number or sign`);
  console.log('  checks passed: the same text in the same order, every page full, no line starts with a sign');

  // ── 9. Signs the word list leaves out, before their ayah's number ──
  for (const { key, sign } of SIGNS_ADDED) {
    const end = toks.find((t) => qc[t.qc].key === key && qc[t.qc].type === 'end' && /^[\u0660-\u0669]+$/.test(t.text));
    if (!end) fail(`${key}: ayah number not found`);
    const row = layout.pages[String(end.page)][end.row];
    const parts = (row.w || '').split(' ');
    let at = parts.lastIndexOf(end.text);
    if (at < 1) fail(`${key}: ayah number not in its row`);
    // A stop sign goes before the ayah's sajdah sign (ؕ ۩ ٢١ in 84:21).
    if (sign !== '\u06E9' && parts[at - 1] === '\u06E9') at--;
    if (parts[at - 1] === sign) {
      console.log(`  ${key}: ${sign} already there (p${end.page} r${end.row + 1})`);
    } else {
      parts.splice(at, 0, sign);
      row.w = parts.join(' ');
      console.log(`  ${key}: ${sign} added before the ayah number (p${end.page} r${end.row + 1})`);
    }
  }

  // ── 10. Rukūʿ signs: on the last word of their ayah, before its number ──
  const lastWord = (key: string) => {
    const end = toks.find((t) => qc[t.qc].key === key && qc[t.qc].type === 'end' && /^[\u0660-\u0669]+$/.test(t.text));
    if (!end) fail(`${key}: ayah number not found`);
    const row = layout.pages[String(end.page)][end.row];
    const parts = (row.w || '').split(' ');
    let at = parts.lastIndexOf(end.text) - 1;
    while (at >= 0 && !parts[at].replace(/[\u200B-\u200F\uFEFF]/g, '')) at--; // ﻿﻿ before a number
    if (at < 0) fail(`${key}: no word before the ayah number in its row`);
    return { row, parts, at, where: `p${end.page} r${end.row + 1}` };
  };
  for (const key of RUKU_ADDED) {
    const { row, parts, at, where } = lastWord(key);
    if (parts[at].includes(RUKU)) {
      console.log(`  ${key}: ع already there (${where})`);
      continue;
    }
    parts[at] = parts[at].replace(/(\u200F*)$/, `${RUKU}$1`); // before the RLM that ends the word
    row.w = parts.join(' ');
    console.log(`  ${key}: ع added (${where})`);
  }
  for (const key of RUKU_REMOVED) {
    const { row, parts, at, where } = lastWord(key);
    if (!parts[at].includes(RUKU)) {
      console.log(`  ${key}: no ع (${where})`);
      continue;
    }
    parts[at] = parts[at].replace(RUKU, '');
    row.w = parts.join(' ');
    console.log(`  ${key}: ع removed (${where})`);
  }

  if (WRITE) {
    fs.writeFileSync(file, JSON.stringify(layout));
    console.log(`  wrote ${path.relative(ROOT, file)}`);
  }
}

(async () => {
  for (const ed of EDITIONS) await fix(ed);
  if (!WRITE) console.log('\n(dry run: pass --write to save)');
})();
