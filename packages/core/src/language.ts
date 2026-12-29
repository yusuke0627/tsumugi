import type { LanguageCode } from "./types.js";

export const LANGUAGE_CODES = ["en", "ja", "zh", "ko", "fr", "de", "es"] as const;

const LANGUAGE_CODE_SET = new Set<string>(LANGUAGE_CODES);

const HANGUL = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/g;
const KANA = /[\u3041-\u3096\u30a1-\u30fa]/g;
const HAN = /[\u3400-\u9fff]/g;
const LATIN_LETTER = /[A-Za-zÀ-ÖØ-öø-ÿœ]/g;
const LATIN_TOKEN = /[A-Za-zÀ-ÖØ-öø-ÿœ]+/g;

type LatinLanguage = "en" | "fr" | "de" | "es";
type ForeignLatin = Exclude<LatinLanguage, "en">;

const FOREIGN_LATIN: readonly ForeignLatin[] = ["fr", "de", "es"];

const MARKS: Record<ForeignLatin, RegExp> = {
  de: /[äöß]/,
  es: /[ñáíóú]/,
  fr: /[àâæçéèêëîïôùûÿœ]/,
};

const WORDS: Record<LatinLanguage, ReadonlySet<string>> = {
  en: new Set([
    "the", "and", "of", "to", "is", "are", "was", "were", "that", "this", "with", "for",
    "from", "have", "has", "had", "be", "been", "it", "its", "which", "they", "their",
    "you", "we", "not", "but", "or", "by", "at", "as", "an", "on", "can", "will", "would",
  ]),
  de: new Set([
    "der", "die", "das", "den", "dem", "und", "nicht", "ich", "ein", "eine", "einen",
    "für", "ist", "sind", "mit", "auf", "von", "zu", "sich", "auch", "wird", "werden",
    "oder", "aber", "dass", "wie", "bei", "nach", "aus", "deutsch",
  ]),
  es: new Set([
    "el", "la", "los", "las", "del", "un", "una", "unos", "por", "para", "como", "qué", "que", "es",
    "son", "está", "con", "pero", "más", "su", "sus", "al", "lo", "se", "y", "español",
  ]),
  fr: new Set([
    "le", "la", "les", "des", "du", "une", "un", "dans", "avec", "pour", "est", "aux",
    "cette", "ce", "qui", "que", "et", "pas", "sur", "sont", "nous", "vous", "il", "elle",
    "au", "mais", "ou",
  ]),
};

export function isLanguageCode(value: unknown): value is LanguageCode {
  return typeof value === "string" && LANGUAGE_CODE_SET.has(value);
}

export function detectLanguage(text: string): LanguageCode {
  const hangul = count(text, HANGUL);
  const kana = count(text, KANA);
  const han = count(text, HAN);
  const latin = count(text, LATIN_LETTER);
  const cjk = hangul + kana + han;

  if (cjk > 0 && cjk * 2 >= latin) {
    if (hangul > 0 && hangul >= kana + han) return "ko";
    if (kana > 0) return "ja";
    return "zh";
  }
  return detectLatinLanguage(text);
}

export function resolveSourceLanguage(
  text: string,
  context = "",
  pageLanguage?: LanguageCode,
): LanguageCode {
  const detected = detectLanguage(text);
  const around = context.trim();

  if (detected === "zh") {
    if (count(around, KANA) > 0) return "ja";
    if (pageLanguage === "ja" && count(around, HAN) === 0) return "ja";
    return "zh";
  }
  if (!isLatin(detected)) return detected;

  const nearby = around ? `${around} ${text}` : text;
  const nearbyScript = detectLanguage(nearby);
  if (!isLatin(nearbyScript)) return detected;

  const evidence = scoreLatin(nearby);
  const decided = decideLatin(evidence);
  if (pageLanguage && isLatin(pageLanguage)) {
    if (!decided || evidence.scores[decided] < 2) return pageLanguage;
  }
  return decided ?? detected;
}

export function pageLanguageOf(text: string, declared = ""): LanguageCode {
  const detected = detectLanguage(text);
  const tag = declared.trim().toLowerCase().split(/[-_]/)[0];
  if (!isLanguageCode(tag)) return detected;
  if (isLatin(tag) && isLatin(detected)) {
    return decideLatin(scoreLatin(text)) ?? tag;
  }
  if (tag === "ja" && detected === "zh") return "ja";
  return detected;
}

export function targetLanguageFor(sourceLang: LanguageCode): LanguageCode {
  return sourceLang === "ja" ? "en" : "ja";
}

export function translationPair(
  text: string,
  context = "",
  pageLanguage?: LanguageCode,
): { sourceLang: LanguageCode; targetLang: LanguageCode } {
  const sourceLang = resolveSourceLanguage(text, context, pageLanguage);
  return { sourceLang, targetLang: targetLanguageFor(sourceLang) };
}

export function dictionarySupports(sourceLang: LanguageCode): boolean {
  return sourceLang === "en" || sourceLang === "ja";
}

export function usesEnglishLearning(text: string): boolean {
  const lang = detectLanguage(text);
  return lang === "en" || lang === "ja";
}

function isLatin(lang: LanguageCode): lang is LatinLanguage {
  return lang === "en" || lang === "fr" || lang === "de" || lang === "es";
}

function count(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}

function detectLatinLanguage(text: string): LanguageCode {
  return decideLatin(scoreLatin(text)) ?? "en";
}

interface LatinEvidence {
  tokens: number;
  scores: Record<LatinLanguage, number>;
}

function scoreLatin(text: string): LatinEvidence {
  const tokens = text.toLowerCase().match(LATIN_TOKEN) ?? [];
  const scores: Record<LatinLanguage, number> = { en: 0, fr: 0, de: 0, es: 0 };
  for (const token of tokens) {
    if (WORDS.en.has(token)) scores.en += 1;
    const matches = FOREIGN_LATIN.filter((lang) => WORDS[lang].has(token) || MARKS[lang].test(token));
    for (const lang of matches) scores[lang] += 1 / matches.length;
  }
  if (/[¿¡]/.test(text)) scores.es += 1;
  return { tokens: tokens.length, scores };
}

function decideLatin({ tokens, scores }: LatinEvidence): LatinLanguage | undefined {
  const best = FOREIGN_LATIN.reduce((a, b) => (scores[b] > scores[a] ? b : a));
  const foreign = scores[best];
  if (foreign > scores.en && foreign / Math.max(tokens, 1) >= 0.08) return best;
  if (scores.en > 0 && scores.en >= foreign) return "en";
  return undefined;
}
