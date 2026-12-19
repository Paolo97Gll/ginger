import { describe, expect, it } from 'vitest';

import { detectLanguage, resolveLanguage, translate } from '../src/i18n';
import { en } from '../src/i18n/en';
import { it as italian } from '../src/i18n/it';

describe('i18n', () => {
  it('detects Italian when any preferred language is Italian', () => {
    expect(detectLanguage(['de-DE', 'it-IT'])).toBe('it');
    expect(detectLanguage(['it'])).toBe('it');
  });

  it('defaults to English', () => {
    expect(detectLanguage(['fr-FR', 'de'])).toBe('en');
    expect(detectLanguage([])).toBe('en');
  });

  it('prefers the explicit override', () => {
    expect(resolveLanguage('en', ['it-IT'])).toBe('en');
    expect(resolveLanguage(undefined, ['it-IT'])).toBe('it');
  });

  it('translates and falls back to English', () => {
    expect(translate('it', 'tab.today')).toBe('Oggi');
    expect(translate('it', 'app.title')).toBe(en['app.title']);
  });

  it('has an Italian text for every key, with the same placeholders', () => {
    const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    // The app name is the same in both languages.
    const keys = (Object.keys(en) as (keyof typeof en)[]).filter((key) => key !== 'app.title');
    expect(keys.filter((key) => !(key in italian))).toEqual([]);
    expect(Object.keys(italian).filter((key) => !(key in en))).toEqual([]);
    expect(keys.filter((key) => placeholders(italian[key]).join() !== placeholders(en[key]).join())).toEqual([]);
  });
});
