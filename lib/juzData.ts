/**
 * Juz (Parah) reference data for the line-based Mushaf readers (15- and 16-line Indo-Pak).
 *
 * Paras are the Indo-Pak ones, named by their opening words: لَنۡ تَنَالُوا begins at 3:92,
 * وَاِذَا سَمِعُوۡا at 5:83, يَعۡتَذِرُوۡنَ at 9:94, رُبَمَا at 15:2, اَمَّنۡ خَلَقَ at 27:60,
 * اُتۡلُ مَاۤ اُوۡحِىَ at 29:45 and وَمَا لِىَ at 36:22 (the Madani juz start a verse or a few
 * later). Each layout has its own start pages (assets/mushaf/layout-*.json juzPages, checked
 * against these verses by tools/fix-mushaf-lines.ts).
 */

export interface Juz {
  number: number;      // 1..30
  name: string;        // Arabic opening words (traditional parah name)
  startSurah: number;  // surah where the para begins
  startAyah: number;   // ayah where the para begins
}

export const JUZ_LIST: Juz[] = [
  { number: 1,  name: 'الٓمّٓ',              startSurah: 1,  startAyah: 1 },
  { number: 2,  name: 'سَيَقُولُ',           startSurah: 2,  startAyah: 142 },
  { number: 3,  name: 'تِلْكَ الرُّسُل',      startSurah: 2,  startAyah: 253 },
  { number: 4,  name: 'لَن تَنَالُوا',        startSurah: 3,  startAyah: 92 },
  { number: 5,  name: 'وَالْمُحْصَنَات',      startSurah: 4,  startAyah: 24 },
  { number: 6,  name: 'لَا يُحِبُّ اللَّهُ',   startSurah: 4,  startAyah: 148 },
  { number: 7,  name: 'وَإِذَا سَمِعُوا',     startSurah: 5,  startAyah: 83 },
  { number: 8,  name: 'وَلَوْ أَنَّنَا',       startSurah: 6,  startAyah: 111 },
  { number: 9,  name: 'قَالَ الْمَلَأُ',       startSurah: 7,  startAyah: 88 },
  { number: 10, name: 'وَاعْلَمُوا',          startSurah: 8,  startAyah: 41 },
  { number: 11, name: 'يَعْتَذِرُونَ',        startSurah: 9,  startAyah: 94 },
  { number: 12, name: 'وَمَا مِن دَآبَّة',     startSurah: 11, startAyah: 6 },
  { number: 13, name: 'وَمَا أُبَرِّئُ',       startSurah: 12, startAyah: 53 },
  { number: 14, name: 'رُبَمَا',             startSurah: 15, startAyah: 2 },
  { number: 15, name: 'سُبْحَانَ الَّذِي',     startSurah: 17, startAyah: 1 },
  { number: 16, name: 'قَالَ أَلَمْ',          startSurah: 18, startAyah: 75 },
  { number: 17, name: 'اقْتَرَبَ',            startSurah: 21, startAyah: 1 },
  { number: 18, name: 'قَدْ أَفْلَحَ',         startSurah: 23, startAyah: 1 },
  { number: 19, name: 'وَقَالَ الَّذِينَ',      startSurah: 25, startAyah: 21 },
  { number: 20, name: 'أَمَّنْ خَلَقَ',        startSurah: 27, startAyah: 60 },
  { number: 21, name: 'اتْلُ مَآ أُوحِيَ',     startSurah: 29, startAyah: 45 },
  { number: 22, name: 'وَمَن يَقْنُتْ',       startSurah: 33, startAyah: 31 },
  { number: 23, name: 'وَمَا لِيَ',           startSurah: 36, startAyah: 22 },
  { number: 24, name: 'فَمَنْ أَظْلَمُ',       startSurah: 39, startAyah: 32 },
  { number: 25, name: 'إِلَيْهِ يُرَدُّ',       startSurah: 41, startAyah: 47 },
  { number: 26, name: 'حٰمٓ',               startSurah: 46, startAyah: 1 },
  { number: 27, name: 'قَالَ فَمَا خَطْبُكُمْ', startSurah: 51, startAyah: 31 },
  { number: 28, name: 'قَدْ سَمِعَ اللَّهُ',    startSurah: 58, startAyah: 1 },
  { number: 29, name: 'تَبَارَكَ الَّذِي',      startSurah: 67, startAyah: 1 },
  { number: 30, name: 'عَمَّ',               startSurah: 78, startAyah: 1 },
];
