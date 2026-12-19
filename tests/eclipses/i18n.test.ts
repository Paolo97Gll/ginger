import { describe, expect, it } from 'vitest';

import { en as english } from '../../src/i18n/en';
import { it as italian } from '../../src/i18n/it';

const en: Record<string, string> = english;
const translated: Record<string, string> = italian;

const keys = Object.keys(en).filter((key) => key.startsWith('eclipse.'));
const placeholders = (text: string) => (text.match(/\{[a-z]+\}/g) ?? []).sort();

describe('eclipse strings', () => {
  it('exist in both languages with the same placeholders', () => {
    expect(keys.length).toBeGreaterThan(50);
    for (const key of keys) {
      expect(translated[key], key).toBeTruthy();
      expect(placeholders(translated[key]), key).toEqual(placeholders(en[key]));
    }
  });

  it('has no Italian string without an English source', () => {
    for (const key of Object.keys(translated).filter((k) => k.startsWith('eclipse.')))
      expect(en[key], key).toBeDefined();
  });
});
