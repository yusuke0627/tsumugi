import { tokenizeEnglish, type LanguageCode } from "@tsumugi/core";

const KATAKANA_ONLY = /^[\u30A0-\u30FFー・\s]+$/;
const HAS_LATIN = /[A-Za-z]/;

export function translationsMatch(left: string, right: string): boolean {
  return left.trim() === right.trim();
}

export function needsReview(
  sourceText: string,
  translatedText: string,
  sourceLang: LanguageCode,
): boolean {
  const source = sourceText.trim();
  const translated = translatedText.trim();
  if (!translated || translationsMatch(source, translated)) return true;
  if (sourceLang === "en" && HAS_LATIN.test(source) && KATAKANA_ONLY.test(translated)) {
    return true;
  }
  if (sourceLang === "en" && !/\s/.test(source) && tokenizeEnglish(source).length === 1) {
    return true;
  }
  if (sourceLang === "ja" && !/\s/.test(source) && [...source].length <= 12) {
    return true;
  }
  return false;
}
