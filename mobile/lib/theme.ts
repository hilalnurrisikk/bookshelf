import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BookStatus } from './types';

export type ThemeMode = 'light' | 'dark';

export interface ThemePalette {
  isDark: boolean;
  bgPrimary: string;
  bgSecondary: string;
  bgCard: string;
  bgCardHover: string;
  accentPrimary: string;
  accentSecondary: string;
  accentTertiary: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  inputBorder: string;
  progressTrack: string;
  progressFill: string;
  buttonPrimaryBg: string;
  buttonPrimaryText: string;
  statTotalBg: string;
  statReadingBg: string;
  statGoalBg: string;
  dangerBg: string;
  dangerText: string;
}

/**
 * Synced directly with web/src/app/globals.css, web/src/app/page.tsx, and web/src/components/BookCard.tsx
 * (Soft Periwinkle #E5E8FA / #4E54C8, Warm Coral #F7B5A5, Peach #FDEAE4, Mint #DDF3E8)
 */
export const LIGHT_THEME: ThemePalette = {
  isDark: false,
  bgPrimary: '#FAF8F5',
  bgSecondary: '#FFFFFF',
  bgCard: '#EEF0FF',
  bgCardHover: '#E5E8FA',
  accentPrimary: '#4E54C8',
  accentSecondary: '#F7B5A5',
  accentTertiary: '#FDEAE4',
  textPrimary: '#27283C',
  textSecondary: '#66677C',
  textMuted: '#66677C',
  border: '#E0E4FF',
  inputBorder: '#C7CEFF',
  progressTrack: '#E5E8FA',
  progressFill: '#4E54C8',
  buttonPrimaryBg: '#4E54C8',
  buttonPrimaryText: '#FFFFFF',
  statTotalBg: '#E5E8FA',
  statReadingBg: '#F7B5A5',
  statGoalBg: '#FDEAE4',
  dangerBg: '#FDEAE4',
  dangerText: '#BE123C',
};

export const DARK_THEME: ThemePalette = {
  isDark: true,
  bgPrimary: '#17172A',
  bgSecondary: '#201F37',
  bgCard: '#292840',
  bgCardHover: '#34324E',
  accentPrimary: '#9995F5',
  accentSecondary: '#F3B2A6',
  accentTertiary: '#D6B8F4',
  textPrimary: '#F5F3FF',
  textSecondary: '#C6C2D9',
  textMuted: '#A5A1BE',
  border: '#41405C',
  inputBorder: '#41405C',
  progressTrack: '#41405C',
  progressFill: '#9995F5',
  buttonPrimaryBg: '#9995F5',
  buttonPrimaryText: '#17172A',
  statTotalBg: '#292840',
  statReadingBg: '#302B43',
  statGoalBg: '#382D46',
  dangerBg: '#302B43',
  dangerText: '#F3B2A6',
};

export interface StatusColorTokens {
  bg: string;
  text: string;
  border: string;
}

/**
 * Exact status badge colors synced with web/src/components/BookCard.tsx:
 * - Want to read: Periwinkle (#E5E8FA / #4E54C8)
 * - Reading: Coral (#F7B5A5 / #27283C)
 * - Finished: Mint (#DDF3E8 / #1F6F4A)
 */
export function getStatusColors(
  status: BookStatus,
  isDark: boolean
): StatusColorTokens {
  if (isDark) {
    switch (status) {
      case 'Want to read':
        return { bg: '#292840', text: '#9995F5', border: '#41405C' };
      case 'Reading':
        return { bg: '#302B43', text: '#F3B2A6', border: '#41405C' };
      case 'Finished':
        return { bg: '#382D46', text: '#D6B8F4', border: '#41405C' };
    }
  }

  switch (status) {
    case 'Want to read':
      return { bg: '#E5E8FA', text: '#4E54C8', border: '#C7CEFF' };
    case 'Reading':
      return { bg: '#F7B5A5', text: '#27283C', border: '#F09D89' };
    case 'Finished':
      return { bg: '#DDF3E8', text: '#1F6F4A', border: '#B9E6D0' };
  }
}

const THEME_STORAGE_KEY = 'lumia_theme_mode';

interface ThemeContextValue {
  mode: ThemeMode;
  palette: ThemePalette;
  setMode: (next: ThemeMode) => void;
  toggleMode: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'light',
  palette: LIGHT_THEME,
  setMode: () => {},
  toggleMode: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>('light');

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((saved) => {
        if (!active) return;
        if (saved === 'dark' || saved === 'light') {
          setModeState(saved);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => {});
  }, []);

  const toggleMode = useCallback(() => {
    setModeState((prev) => {
      const next: ThemeMode = prev === 'light' ? 'dark' : 'light';
      AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => {});
      return next;
    });
  }, []);

  const palette = mode === 'dark' ? DARK_THEME : LIGHT_THEME;

  return createElement(
    ThemeContext.Provider,
    { value: { mode, palette, setMode, toggleMode } },
    children
  );
}

export function useTheme(): ThemePalette {
  return useContext(ThemeContext).palette;
}

export function useThemeController() {
  return useContext(ThemeContext);
}

export const WEB_BASE_URL = 'https://bookshelf-theta-ten.vercel.app';
