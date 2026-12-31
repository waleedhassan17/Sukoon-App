import React, { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DataSyncService } from '@/lib/dataSyncService';
import { ayahNumberOfText } from '@/lib/mushafService';

export interface SavedVerse {
  surah: number;
  surahName?: string;
  ayah: number;
  arabic: string;
  english: string;
  urdu?: string;
  emotions?: string[];
  savedAt: number;  // Changed to number (Date.now())
}

interface SavedVersesContextType {
  savedVerses: SavedVerse[];
  saveVerse: (verse: Omit<SavedVerse, 'savedAt'>) => void;
  removeVerse: (surah: number, ayah: number) => void;
  isVerseSaved: (surah: number, ayah: number) => boolean;
  clearAllVerses: () => void;
  getSavedCount: () => number;
  getTodaySavedCount: () => number;
}

/**
 * The reader once numbered Al-Fatiha from اَلۡحَمۡدُ (its Bismillah unnumbered), so its bookmarks
 * hold an ayah number one too low. Each Al-Fatiha bookmark takes the number of the ayah its
 * saved Arabic is; anything that matches no ayah keeps its number. Returns `verses` itself
 * when nothing changes.
 */
export function withFatihaNumbers(verses: SavedVerse[]): SavedVerse[] {
  let changed = false;
  const seen = new Set<string>();
  const out: SavedVerse[] = [];
  for (const v of verses) {
    let verse = v;
    if (v.surah === 1 && v.arabic) {
      const n = ayahNumberOfText(1, v.arabic);
      if (n != null && n !== v.ayah) {
        verse = { ...v, ayah: n };
        changed = true;
      }
    }
    const key = `${verse.surah}:${verse.ayah}`;
    if (seen.has(key)) {
      changed = true; // the same ayah saved under both numbers: keep the newer (first) one
      continue;
    }
    seen.add(key);
    out.push(verse);
  }
  return changed ? out : verses;
}

const SavedVersesContext = createContext<SavedVersesContextType>({
  savedVerses: [],
  saveVerse: () => {},
  removeVerse: () => {},
  isVerseSaved: () => false,
  clearAllVerses: () => {},
  getSavedCount: () => 0,
  getTodaySavedCount: () => 0,
});

const STORAGE_KEY = 'sukoon_saved_verses';

export function SavedVersesProvider({ children }: { children: React.ReactNode }) {
  const [savedVerses, setSavedVerses] = useState<SavedVerse[]>([]);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then(data => {
      if (!data) return;
      const stored: SavedVerse[] = JSON.parse(data);
      const fixed = withFatihaNumbers(stored);
      if (fixed === stored) setSavedVerses(stored);
      else persist(fixed);
    }).catch(() => {});
  }, []);

  const persist = (verses: SavedVerse[]) => {
    setSavedVerses(verses);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(verses)).catch(() => {});
    // Background cloud sync
    DataSyncService.saveSavedAyahs(verses).catch(() => {});
  };

  const saveVerse = (verse: Omit<SavedVerse, 'savedAt'>) => {
    if (isVerseSaved(verse.surah, verse.ayah)) return;
    persist([{ ...verse, savedAt: Date.now() }, ...savedVerses]);
  };

  const removeVerse = (surah: number, ayah: number) => {
    persist(savedVerses.filter(v => !(v.surah === surah && v.ayah === ayah)));
  };

  const isVerseSaved = (surah: number, ayah: number) =>
    savedVerses.some(v => v.surah === surah && v.ayah === ayah);

  const clearAllVerses = () => persist([]);

  const getSavedCount = () => savedVerses.length;

  const getTodaySavedCount = () => {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayMs = todayStart.getTime();
    return savedVerses.filter(v => v.savedAt >= todayMs).length;
  };

  return (
    <SavedVersesContext.Provider value={{
      savedVerses,
      saveVerse,
      removeVerse,
      isVerseSaved,
      clearAllVerses,
      getSavedCount,
      getTodaySavedCount,
    }}>
      {children}
    </SavedVersesContext.Provider>
  );
}

export const useSavedVerses = () => useContext(SavedVersesContext);
