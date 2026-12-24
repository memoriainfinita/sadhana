import { describe, expect, test } from 'vitest';
import { LANGUAGES, BASE_LANG, pickInitialLang } from './index.js';

describe('language registry', () => {
  test('offers only languages with a dictionary', async () => {
    const dictionaries = Object.keys(import.meta.glob('./locales/!(*.test).js')).map((path) => path.match(/(\w+)\.js$/)[1]);
    expect(LANGUAGES.map((l) => l.code).sort()).toEqual(dictionaries.sort());
    expect(LANGUAGES.some((l) => l.code === BASE_LANG)).toBe(true);
  });
});

describe('pickInitialLang', () => {
  test('prefers a valid stored value', () => {
    expect(pickInitialLang('es', 'en-GB')).toBe('es');
  });

  test('falls back to the browser language', () => {
    expect(pickInitialLang(null, 'es-MX')).toBe('es');
  });

  test('a browser in another language gets English', () => {
    expect(pickInitialLang(null, 'fr-FR')).toBe('en');
    expect(pickInitialLang('fr', undefined)).toBe('en');
  });
});
