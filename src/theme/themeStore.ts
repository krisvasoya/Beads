import { create } from 'zustand';
import { ThemeMode } from '@/types/billing';
import { dbService } from '@/services/db.service';

interface ThemeState {
  themeMode: ThemeMode;
  resolvedTheme: 'light' | 'dark';
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  initializeTheme: () => Promise<void>;
}

function resolveSystemTheme(): 'light' | 'dark' {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

function applyThemeToDocument(mode: ThemeMode): 'light' | 'dark' {
  const resolved = mode === 'system' ? resolveSystemTheme() : mode;
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = resolved;
    document.documentElement.classList.toggle('dark', resolved === 'dark');
  }
  return resolved;
}

export const useThemeStore = create<ThemeState>((set) => ({
  themeMode: 'light',
  resolvedTheme: 'light',
  initializeTheme: async () => {
    try {
      const stored = await dbService.getPreference('theme');
      const mode: ThemeMode =
        stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'light';
      const resolved = applyThemeToDocument(mode);
      set({ themeMode: mode, resolvedTheme: resolved });
    } catch {
      const resolved = applyThemeToDocument('light');
      set({ themeMode: 'light', resolvedTheme: resolved });
    }
  },
  setThemeMode: async (mode) => {
    const resolved = applyThemeToDocument(mode);
    set({ themeMode: mode, resolvedTheme: resolved });
    try {
      await dbService.setPreference('theme', mode);
    } catch {
      // ignore persistence error in preview
    }
  },
}));
