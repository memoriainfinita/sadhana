// Only languages with a dictionary. Pali is partial on purpose: what it lacks comes from BASE_LANG.
export const LANGUAGES = [
  { code: 'es', native: 'Español' },
  { code: 'en', native: 'English' },
  { code: 'pi', native: 'Pāli' },
];

// Where a missing text is looked up. The one offered to a browser in another language is DEFAULT_LANG.
export const DEFAULT_LANG = 'en';
export const BASE_LANG = 'es';

const CODES = new Set(LANGUAGES.map((l) => l.code));

// Stored choice wins; else match navigator language prefix; else English.
export function pickInitialLang(stored, navigatorLang) {
  if (stored && CODES.has(stored)) return stored;
  const prefix = (navigatorLang ?? '').slice(0, 2).toLowerCase();
  if (CODES.has(prefix)) return prefix;
  return DEFAULT_LANG;
}
