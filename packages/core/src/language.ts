import type { LanguageCode } from "./types.js";

export const LANGUAGE_CODES = ["en", "ja", "zh", "ko", "fr", "de", "es"] as const;

const LANGUAGE_CODE_SET = new Set<string>(LANGUAGE_CODES);

const HANGUL = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/;
const KANA = /[\u3040-\u30ff]/;
const HAN = /[\u3400-\u9fff]/;
const LATIN_TOKEN = /[A-Za-zÀ-ÖØ-öø-ÿ]+/g;

const GERMAN_MARKS = /[äöüß]/i;
const SPANISH_MARKS = /[ñ¿¡]/i;
const FRENCH_MARKS = /[àâæçéèêëîïôùûüÿœ]/i;

const GERMAN_WORDS = new Set(["der", "das", "und", "nicht", "ich", "ein", "eine", "für", "deutsch"]);
const SPANISH_WORDS = new Set(["los", "las", "del", "una", "por", "para", "como", "qué", "español"]);
const FRENCH_WORDS = new Set(["le", "la", "les", "des", "une", "dans", "avec", "pour", "est", "aux", "cette"]);

export function isLanguageCode(value: unknown): value is LanguageCode {
  return typeof value === "string" && LANGUAGE_CODE_SET.has(value);
}

export function detectLanguage(text: string): LanguageCode {
  if (HANGUL.test(text)) return "ko";
  if (KANA.test(text)) return "ja";
  if (HAN.test(text)) return "zh";
  return detectLatinLanguage(text);
}

export function resolveSourceLanguage(text: string, context = ""): LanguageCode {
  const detected = detectLanguage(text);
  const around = context.trim() ? detectLanguage(`${context} ${text}`) : detected;
  if (detected === "zh" && around === "ja") return "ja";
  if (detected === "en" && (around === "fr" || around === "de" || around === "es")) return around;
  return detected;
}

export function targetLanguageFor(sourceLang: LanguageCode): LanguageCode {
  return sourceLang === "ja" ? "en" : "ja";
}

export function translationPair(
  text: string,
  context = "",
): { sourceLang: LanguageCode; targetLang: LanguageCode } {
  const sourceLang = resolveSourceLanguage(text, context);
  return { sourceLang, targetLang: targetLanguageFor(sourceLang) };
}

export function dictionarySupports(sourceLang: LanguageCode): boolean {
  return sourceLang === "en" || sourceLang === "ja";
}

export function usesEnglishLearning(text: string): boolean {
  const lang = detectLanguage(text);
  return lang === "en" || lang === "ja";
}

function detectLatinLanguage(text: string): LanguageCode {
  if (GERMAN_MARKS.test(text)) return "de";
  if (SPANISH_MARKS.test(text)) return "es";
  if (FRENCH_MARKS.test(text)) return "fr";

  const tokens = text.toLowerCase().match(LATIN_TOKEN) ?? [];
  if (tokens.some((token) => GERMAN_WORDS.has(token))) return "de";
  if (tokens.some((token) => SPANISH_WORDS.has(token))) return "es";
  if (tokens.some((token) => FRENCH_WORDS.has(token))) return "fr";
  return "en";
}
