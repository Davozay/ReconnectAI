import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ThemeName = 'light' | 'dark';

/* Full ReConnect token palette, ported 1:1 from frontend/src/styles/tokens.css.
   The legacy aliases (card, muted, primary, ...) keep older screens working. */

export interface ThemeFonts {
  body: string;
  bodyMedium: string;
  bodySemibold: string;
  bodyBold: string;
  display: string;
  displayBold: string;
  displayHeavy: string;
}

export interface ThemeColors {
  bg: string;
  bgDeep: string;
  surface: string;
  surfaceTint: string;
  field: string;
  text: string;
  textSoft: string;
  textFaint: string;
  accent: string;
  accentStrong: string;
  accentInk: string;
  accentSoft: string;
  accentLine: string;
  coral: string;
  coralDeep: string;
  coralSoft: string;
  coralLine: string;
  coralText: string;
  green: string;
  greenSoft: string;
  rose: string;
  roseSoft: string;
  line: string;
  lineSoft: string;
  toastBg: string;
  toastFg: string;
  ring1: string;
  ring2: string;
  /* legacy aliases */
  card: string;
  muted: string;
  border: string;
  primary: string;
  primaryText: string;
  danger: string;
  success: string;
  amber: string;
  inputBg: string;
}

const FONTS: ThemeFonts = {
  body: 'DMSans_400Regular',
  bodyMedium: 'DMSans_500Medium',
  bodySemibold: 'DMSans_600SemiBold',
  bodyBold: 'DMSans_700Bold',
  display: 'PlusJakartaSans_600SemiBold',
  displayBold: 'PlusJakartaSans_700Bold',
  displayHeavy: 'PlusJakartaSans_800ExtraBold',
};

const LIGHT: ThemeColors = {
  bg: '#f7f8fa',
  bgDeep: '#eef0f4',
  surface: '#ffffff',
  surfaceTint: '#f4f5f8',
  field: '#ffffff',
  text: '#171717',
  textSoft: '#55555e',
  textFaint: '#8e8e99',
  accent: '#6255e8',
  accentStrong: '#4f44d6',
  accentInk: '#3e34b8',
  accentSoft: '#efedfd',
  accentLine: '#cfc9f7',
  coral: '#ff766b',
  coralDeep: '#e85a4f',
  coralSoft: '#ffedeb',
  coralLine: '#ffc9c4',
  coralText: '#8a3d12',
  green: '#16a34a',
  greenSoft: '#e7f6ec',
  rose: '#e5484d',
  roseSoft: '#fdecec',
  line: '#e8e8ed',
  lineSoft: '#f0f0f4',
  toastBg: '#17171e',
  toastFg: '#ffffff',
  ring1: '#6255e8',
  ring2: '#ff766b',
  card: '#ffffff',
  muted: '#55555e',
  border: '#e8e8ed',
  primary: '#6255e8',
  primaryText: '#ffffff',
  danger: '#e5484d',
  success: '#16a34a',
  amber: '#ff766b',
  inputBg: '#ffffff',
};

const DARK: ThemeColors = {
  bg: '#0f1015',
  bgDeep: '#0b0c10',
  surface: '#1a1b23',
  surfaceTint: '#23242e',
  field: '#0f1015',
  text: '#f5f5f7',
  textSoft: '#b9b9c4',
  textFaint: '#82828d',
  accent: '#8b80ff',
  accentStrong: '#9d94ff',
  accentInk: '#c4bef9',
  accentSoft: '#26234d',
  accentLine: '#4a4390',
  coral: '#ff8a80',
  coralDeep: '#ff766b',
  coralSoft: '#38211e',
  coralLine: '#6b3a34',
  coralText: '#ffb4ab',
  green: '#4ade80',
  greenSoft: '#142e1e',
  rose: '#ff8a80',
  roseSoft: '#38211e',
  line: '#30313a',
  lineSoft: '#23242b',
  toastBg: '#f5f5f7',
  toastFg: '#171717',
  ring1: '#6255e8',
  ring2: '#ff766b',
  card: '#1a1b23',
  muted: '#b9b9c4',
  border: '#30313a',
  primary: '#8b80ff',
  primaryText: '#ffffff',
  danger: '#ff8a80',
  success: '#4ade80',
  amber: '#ff8a80',
  inputBg: '#0f1015',
};

interface ThemeValue {
  theme: ThemeName;
  preference: ThemePreference;
  setPreference: (p: ThemePreference) => void;
  colors: ThemeColors;
  fonts: ThemeFonts;
}

const ThemeContext = createContext<ThemeValue | null>(null);
const STORAGE_KEY = 'reconnect:theme';

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((v) => {
        if (v === 'light' || v === 'dark' || v === 'system') setPreferenceState(v);
      })
      .catch(() => {});
  }, []);

  const setPreference = (p: ThemePreference) => {
    setPreferenceState(p);
    AsyncStorage.setItem(STORAGE_KEY, p).catch(() => {});
  };

  const theme: ThemeName =
    preference === 'system' ? (system === 'dark' ? 'dark' : 'light') : preference;

  const value = useMemo(
    () => ({
      theme,
      preference,
      setPreference,
      colors: theme === 'dark' ? DARK : LIGHT,
      fonts: FONTS,
    }),
    [theme, preference],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
