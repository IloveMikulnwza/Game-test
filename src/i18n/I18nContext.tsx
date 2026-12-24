import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { AppLanguage, LanguageMode } from '../engine/types.ts';
import {
  LANGUAGE_OPTIONS,
  translate,
  type LanguageOption,
  type TranslationKey,
} from './translations.ts';
import { UiLocaleSync } from './UiLocaleSync.tsx';

export interface I18nContextValue {
  language: AppLanguage;
  languageMode: LanguageMode;
  detectedCountry: string | null;
  detectedLanguage: AppLanguage;
  options: LanguageOption[];
  t: (key: TranslationKey) => string;
  setLanguage: (lang: AppLanguage) => void;
  setAutoLanguage: () => void;
}

const I18nContext = createContext<I18nContextValue>({
  language: 'th',
  languageMode: 'auto',
  detectedCountry: null,
  detectedLanguage: 'th',
  options: LANGUAGE_OPTIONS,
  t: (key) => translate('th', key),
  setLanguage: () => {},
  setAutoLanguage: () => {},
});

export function I18nProvider({
  language,
  languageMode,
  detectedCountry,
  detectedLanguage,
  onSelectLanguage,
  onSelectAuto,
  children,
}: {
  language: AppLanguage;
  languageMode: LanguageMode;
  detectedCountry: string | null;
  detectedLanguage: AppLanguage;
  onSelectLanguage: (lang: AppLanguage) => void;
  onSelectAuto: () => void;
  children: ReactNode;
}) {
  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      languageMode,
      detectedCountry,
      detectedLanguage,
      options: LANGUAGE_OPTIONS,
      t: (key: TranslationKey) => translate(language, key),
      setLanguage: onSelectLanguage,
      setAutoLanguage: onSelectAuto,
    }),
    [language, languageMode, detectedCountry, detectedLanguage, onSelectLanguage, onSelectAuto]
  );

  return (
    <I18nContext.Provider value={value}>
      <UiLocaleSync language={language} />
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}
