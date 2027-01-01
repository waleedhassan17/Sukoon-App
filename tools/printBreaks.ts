/**
 * Line breaks the printed editions make one word away from quran.com's (and our source's):
 * the word named moves from the start of row+1 to the end of `row` (up), or the other way
 * (down), or only the first letter of that word moves up (head). Rows count from 1 on the
 * page; a word is named by its letters and digits only.
 *
 * Where these come from: quran.com's per-word Indo-Pak texts are shifted by one inside a few
 * verses (a word written in two parts takes two places, and a later place holds two words),
 * while its line numbers belong to the places. A break inside such a verse can be a word off,
 * or fall inside the word. Every candidate in both editions was looked up in a scan of the
 * printed Mushaf (2027-01-01): Qudratullah 15-line and Taj Company 16-line, both on
 * archive.org. Those that differ are listed. The rest are as printed, among them 3:129 in the
 * 16-line edition, whose print does end a line with the وَ that starts the next line's word.
 *
 * tools/fix-mushaf-lines.ts applies these; __tests__/mushafLayout.test.ts checks the layouts.
 */
export const PRINT_BREAKS: { lines: number; page: number; row: number; key: string; up?: string; down?: string; head?: string }[] = [
  { lines: 15, page: 27, row: 8, key: '2:181', down: 'اِنَّ' }, // printed at the start of r9
  { lines: 15, page: 472, row: 1, key: '40:41', up: '٤١' }, // printed at the end of r1, after its sign
  { lines: 15, page: 579, row: 13, key: '74:46', up: 'كُنَّا' }, // with its وَ: the word is printed whole
  { lines: 15, page: 602, row: 7, key: '93:7', up: 'لًّا' }, // the end of a word printed whole on r7
  { lines: 16, page: 492, row: 4, key: '59:4', up: 'اللّٰهَ' },
  { lines: 16, page: 523, row: 1, key: '74:46', up: 'نُكَذِّبُ' },
  { lines: 16, page: 545, row: 9, key: '103:3', up: 'عَمِلُوا' }, // with its وَ: the word is printed whole
  { lines: 16, page: 547, row: 3, key: '109:5', up: 'اَنۡـتُمۡ' },
  // head: the print ends the line with the first letter of the next line's first word (as at
  // 3:129): وَّ | لَا شَفَاعَةٌ and وَ | لَا يَـُٔوۡدُهٗ on Taj's page 39 (our 38).
  { lines: 16, page: 38, row: 7, key: '2:254', head: 'و' },
  { lines: 16, page: 38, row: 12, key: '2:255', head: 'و' },
];
