/**
 * Surahs cached before standardArabicLetters() still hold Urdu letters stored
 * as presentation forms, which Jameel Noori Nastaleeq cannot draw. The reader
 * converts them as it opens the surah, without purging the cache (someone
 * offline keeps every surah they had).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QuranService } from '../lib/quranService';

const SURAH = 112;

beforeEach(async () => {
  await AsyncStorage.clear();
  global.fetch = jest.fn(() => Promise.reject(new Error('offline'))) as any;
});

it('opens a cached surah with the Urdu in letters the Nastaliq font can draw', async () => {
  await AsyncStorage.setItem(`@quran_surah_${SURAH}`, JSON.stringify({
    timestamp: Date.now(),
    data: {
      meta: { number: SURAH, name: 'سورة الإخلاص', englishName: 'Al-Ikhlas', englishNameTranslation: 'Sincerity', numberOfAyahs: 1, revelationType: 'Meccan' },
      bismillahText: 'بِسْمِ ٱللَّهِ',
      ayahs: [{
        number: 6222, numberInSurah: 1, text: 'قُلْ هُوَ ٱللَّهُ أَحَدٌ',
        translation: 'Say, "He is Allāh, [who is] One."',
        urduTranslation: 'آپ کہہ دیجئے کہ وه اللہ تعالیٰ ایک ہی ہے، وا\uFEFB حفا\uFEC7ت',
      }],
    },
  }));

  const surah = await QuranService.getSurah(SURAH);

  expect(surah.ayahs[0].urduTranslation).toBe('آپ کہہ دیجئے کہ وه اللہ تعالیٰ ایک ہی ہے، والا حفاظت');
  expect(surah.ayahs[0].translation).toBe('Say, "He is Allāh, [who is] One."');
  expect(surah.ayahs[0].text).toBe('قُلْ هُوَ ٱللَّهُ أَحَدٌ');
  expect(global.fetch).not.toHaveBeenCalled();
});
