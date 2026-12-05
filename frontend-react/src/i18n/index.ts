import { create } from "zustand";
import { enMessages } from "./en";
import { viMessages } from "./vi";

export type Locale = "vi" | "en";

const LOCALE_STORAGE_KEY = "davs:locale";

const DICTIONARIES = {
  vi: viMessages,
  en: enMessages,
} as const;

function loadInitialLocale(): Locale {
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === "vi" || saved === "en") return saved;
  } catch {
    // ignore storage errors
  }
  return "vi";
}

type I18nState = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
};

export const useI18nStore = create<I18nState>((set) => ({
  locale: loadInitialLocale(),
  setLocale: (locale) => {
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // ignore storage errors
    }
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale;
    }
    set({ locale });
  },
}));

export function translate(locale: Locale, key: string): string {
  const dict = DICTIONARIES[locale] ?? DICTIONARIES.vi;
  const parts = key.split(".");
  let current: unknown = dict;
  for (const part of parts) {
    if (current && typeof current === "object" && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return key;
    }
  }
  return typeof current === "string" ? current : key;
}

export function useI18n() {
  const locale = useI18nStore((s) => s.locale);
  const setLocale = useI18nStore((s) => s.setLocale);
  return {
    locale,
    setLocale,
    t: (key: string) => translate(locale, key),
  };
}
