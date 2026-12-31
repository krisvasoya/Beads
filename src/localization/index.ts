import { create } from 'zustand';
import { AppLanguage } from '@/types/billing';
import { translations } from './translations';
import { dbService } from '@/services/db.service';

interface LanguageState {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => Promise<void>;
  initializeLanguage: () => Promise<void>;
}

export const useLanguageStore = create<LanguageState>((set) => ({
  language: 'en',
  initializeLanguage: async () => {
    try {
      const stored = await dbService.getPreference('language');
      if (stored === 'en' || stored === 'gu') {
        set({ language: stored });
      }
    } catch {
      // keep default 'en'
    }
  },
  setLanguage: async (lang) => {
    set({ language: lang });
    try {
      await dbService.setPreference('language', lang);
    } catch {
      // ignore persistence error in preview
    }
  },
}));

export function useLanguage() {
  const language = useLanguageStore((s) => s.language);
  const setLanguage = useLanguageStore((s) => s.setLanguage);
  const t = language === 'gu' ? translations.gu : translations.en;
  return {
    language,
    isGu: language === 'gu',
    setLanguage,
    t,
  };
}
