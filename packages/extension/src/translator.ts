import {
  dictionarySupports,
  targetLanguageFor,
  tokenizeEnglish,
  translationPair,
  type LanguageCode,
} from "@tsumugi/core";
import { defaultGloss, JA_EN, lookupEntry, pickSense } from "./dictionary.js";
import type { ChromeTranslatorAvailability } from "./protocol.js";
import { acceptGloss, askShortSense as defaultAskShortSense } from "./prompt.js";
import { needsReview, translationsMatch } from "./review.js";

export interface TranslateRequest {
  text: string;
  sourceLang?: LanguageCode;
  targetLang?: LanguageCode;
  contextBefore?: string;
  contextAfter?: string;
}

export type AskShortSense = (input: {
  term: string;
  sentence: string;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
}) => Promise<string | undefined>;

export interface TranslateResult {
  text: string;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  backend: "gcp-translate" | "chrome-translator" | "local-dictionary";
}

export class TranslationUnavailableError extends Error {
  readonly sourceLang: LanguageCode;
  readonly targetLang: LanguageCode;

  constructor(sourceLang: LanguageCode, targetLang: LanguageCode) {
    super("Translation unavailable");
    this.name = "TranslationUnavailableError";
    this.sourceLang = sourceLang;
    this.targetLang = targetLang;
  }
}

export interface TranslatorBackend {
  readonly name: TranslateResult["backend"];
  available(request?: TranslateRequest): Promise<boolean>;
  translate(request: TranslateRequest): Promise<TranslateResult>;
}

interface ChromeTranslator {
  translate(text: string): Promise<string>;
}

interface ChromeTranslatorStatic {
  availability(options: { sourceLanguage: string; targetLanguage: string }): Promise<string>;
  create(options: { sourceLanguage: string; targetLanguage: string }): Promise<ChromeTranslator>;
}

const translatorCache = new Map<string, Promise<ChromeTranslator>>();

function getChromeTranslator(): ChromeTranslatorStatic | undefined {
  const candidate = (globalThis as { Translator?: ChromeTranslatorStatic }).Translator;
  return candidate;
}

export function languagePair(request: TranslateRequest): { sourceLang: LanguageCode; targetLang: LanguageCode } {
  const context = [request.contextBefore, request.contextAfter].filter(Boolean).join(" ");
  const detected = translationPair(request.text, context);
  const sourceLang = request.sourceLang ?? detected.sourceLang;
  const targetLang = request.targetLang ?? targetLanguageFor(sourceLang);
  return { sourceLang, targetLang };
}

function cacheKey(sourceLang: string, targetLang: string): string {
  return `${sourceLang}:${targetLang}`;
}

export function resetTranslatorCache(): void {
  translatorCache.clear();
}

export class ChromeTranslatorBackend implements TranslatorBackend {
  readonly name = "chrome-translator" as const;

  async availability(request?: TranslateRequest): Promise<ChromeTranslatorAvailability> {
    const api = getChromeTranslator();
    if (!api) return "unavailable";
    const { sourceLang, targetLang } = languagePair(request ?? { text: "context" });
    try {
      const status = await api.availability({ sourceLanguage: sourceLang, targetLanguage: targetLang });
      if (status === "available" || status === "downloadable" || status === "downloading") {
        return status;
      }
      return "unavailable";
    } catch {
      return "unavailable";
    }
  }

  async available(request?: TranslateRequest): Promise<boolean> {
    return (await this.availability(request)) !== "unavailable";
  }

  async translate(request: TranslateRequest): Promise<TranslateResult> {
    const api = getChromeTranslator();
    if (!api) throw new Error("Translator API unavailable");
    const { sourceLang, targetLang } = languagePair(request);
    const key = cacheKey(sourceLang, targetLang);
    let pending = translatorCache.get(key);
    if (!pending) {
      pending = api.create({ sourceLanguage: sourceLang, targetLanguage: targetLang });
      translatorCache.set(key, pending);
    }
    try {
      const translator = await pending;
      const text = await translator.translate(request.text);
      return { text, sourceLang, targetLang, backend: this.name };
    } catch (error) {
      translatorCache.delete(key);
      throw error;
    }
  }
}

export class LocalDictionaryBackend implements TranslatorBackend {
  readonly name = "local-dictionary" as const;

  async available(request?: TranslateRequest): Promise<boolean> {
    if (!request) return true;
    return dictionarySupports(languagePair(request).sourceLang);
  }

  async translate(request: TranslateRequest): Promise<TranslateResult> {
    const { sourceLang, targetLang } = languagePair(request);
    if (!dictionarySupports(sourceLang)) {
      throw new TranslationUnavailableError(sourceLang, targetLang);
    }
    const text = sourceLang === "en" ? translateEnglish(request.text) : translateJapanese(request.text);
    return { text, sourceLang, targetLang, backend: this.name };
  }
}

function translateEnglish(text: string): string {
  const whole = lookupEntry(text, "en");
  if (whole) return defaultGloss(whole);
  const tokens = tokenizeEnglish(text);
  if (tokens.length === 0) return text;
  return tokens
    .map((token) => {
      const entry = lookupEntry(token, "en");
      return entry ? defaultGloss(entry) : token;
    })
    .join(" / ");
}

function translateJapanese(text: string): string {
  const trimmed = text.trim();
  const whole = lookupEntry(trimmed, "ja");
  if (whole) return defaultGloss(whole);
  for (const [ja, en] of Object.entries(JA_EN)) {
    if (trimmed.includes(ja)) return defaultGloss(en);
  }
  return trimmed;
}

export async function createTranslator(
  backends: TranslatorBackend[] = [new ChromeTranslatorBackend(), new LocalDictionaryBackend()],
): Promise<TranslatorBackend> {
  for (const backend of backends) {
    if (await backend.available()) return backend;
  }
  return new LocalDictionaryBackend();
}

export async function readChromeTranslatorAvailability(
  request?: TranslateRequest,
): Promise<ChromeTranslatorAvailability> {
  return new ChromeTranslatorBackend().availability(request);
}

export async function translateWithChrome(request: TranslateRequest): Promise<TranslateResult> {
  const chrome = new ChromeTranslatorBackend();
  if (!(await chrome.available(request))) {
    throw new Error("Translator API unavailable");
  }
  return chrome.translate(request);
}

export async function translateText(
  request: TranslateRequest,
  backends: TranslatorBackend[] = [new ChromeTranslatorBackend(), new LocalDictionaryBackend()],
): Promise<TranslateResult> {
  for (const backend of backends) {
    if (!(await backend.available(request))) continue;
    try {
      return await reviewTranslation(await backend.translate(request), request);
    } catch {
      // Try the next backend when on-device translation cannot start or fails.
    }
  }
  const pair = languagePair(request);
  if (!dictionarySupports(pair.sourceLang)) {
    throw new TranslationUnavailableError(pair.sourceLang, pair.targetLang);
  }
  return reviewTranslation(await new LocalDictionaryBackend().translate(request), request);
}

export async function reviewTranslation(
  initial: TranslateResult,
  request: TranslateRequest,
  askShortSense: AskShortSense = defaultAskShortSense,
): Promise<TranslateResult> {
  if (!dictionarySupports(initial.sourceLang)) return initial;
  if (!needsReview(request.text, initial.text, initial.sourceLang)) return initial;

  const sentence = [request.contextBefore, request.text, request.contextAfter]
    .filter(Boolean)
    .join(" ");
  const entry = lookupEntry(request.text, initial.sourceLang);
  const sense =
    initial.sourceLang === "ja" ? undefined : entry ? pickSense(entry, sentence) : undefined;
  if (sense) {
    if (translationsMatch(initial.text, sense)) return initial;
    if (typeof entry === "string" && sense.includes("、") && !looksSuspicious(request.text, initial)) {
      return initial;
    }
    return { ...initial, text: sense };
  }

  const guessed = acceptGloss(
    request.text,
    await askShortSense({
      term: request.text,
      sentence,
      sourceLang: initial.sourceLang,
      targetLang: initial.targetLang,
    }),
  );
  if (!guessed) return initial;
  return { ...initial, text: guessed };
}

function looksSuspicious(sourceText: string, initial: TranslateResult): boolean {
  const translated = initial.text.trim();
  if (!translated || translationsMatch(sourceText, translated)) return true;
  return initial.sourceLang === "en" && /^[\u30A0-\u30FFー・\s]+$/.test(translated);
}
