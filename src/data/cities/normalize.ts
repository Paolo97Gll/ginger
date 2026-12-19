/** Letters that Unicode decomposition does not reduce to a base letter. */
const SPECIAL_LETTERS: Record<string, string> = {
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  đ: 'd',
  ð: 'd',
  þ: 'th',
  ł: 'l',
  ı: 'i',
};

const SPECIAL_LETTERS_PATTERN = /[ßæœøđðþłı]/g;
const COMBINING_MARKS = /\p{M}+/gu;
const NON_ALPHANUMERIC = /[^\p{L}\p{N}]+/gu;
const SAINT = /(^| )(?:saint|sankt|sint)(?= |$)/g;
const SAINTE = /(^| )sainte(?= |$)/g;
const ASCII_ONLY = /^\p{ASCII}*$/u;

/**
 * Normalizes a place name or a search query for matching: Unicode decomposition without diacritics, lower case,
 * every run of punctuation (apostrophes, hyphens, dots, commas) turned into a single space, and the "Saint" family
 * (saint, sankt, sint, st.) folded into `st` (sainte into `ste`) so that "Saint-Denis" and "St. Denis" are equal.
 */
export function normalizeText(text: string): string {
  let result = text.toLowerCase();
  if (!ASCII_ONLY.test(result)) {
    result = result
      .normalize('NFD')
      .replace(COMBINING_MARKS, '')
      .replace(SPECIAL_LETTERS_PATTERN, (letter) => SPECIAL_LETTERS[letter]);
  }
  return result.replace(NON_ALPHANUMERIC, ' ').trim().replace(SAINT, '$1st').replace(SAINTE, '$1ste');
}
