import type { ComponentChildren } from 'preact';
import { createContext } from 'preact';
import { useContext, useEffect } from 'preact/hooks';

import { type Dictionary, en, type TranslationKey } from './en';
import { it } from './it';

export type Language = 'en' | 'it';

const dictionaries: Record<Language, Partial<Dictionary>> = { en, it };

/** Returns Italian if any preferred language is Italian, English otherwise. */
export function detectLanguage(languages: readonly string[]): Language {
  return languages.some((lang) => lang.toLowerCase().startsWith('it')) ? 'it' : 'en';
}

/** Resolves the active language: an explicit override wins over the device languages. */
export function resolveLanguage(override?: Language, languages: readonly string[] = navigator.languages): Language {
  return override ?? detectLanguage(languages);
}

/** Translates a key, falling back to English when the language lacks it. */
export function translate(language: Language, key: TranslationKey): string {
  return dictionaries[language][key] ?? en[key];
}

const LanguageContext = createContext<Language>('en');

/** Provides the language to the tree and keeps `<html lang>` in sync. */
export function I18nProvider(props: { language: Language; children: ComponentChildren }) {
  useEffect(() => {
    document.documentElement.lang = props.language;
  }, [props.language]);
  return <LanguageContext.Provider value={props.language}>{props.children}</LanguageContext.Provider>;
}

/** Hook returning the `t(key)` translation function. */
export function useT(): (key: TranslationKey) => string {
  const language = useContext(LanguageContext);
  return (key) => translate(language, key);
}

/** Hook returning the active language. */
export function useLanguage(): Language {
  return useContext(LanguageContext);
}
