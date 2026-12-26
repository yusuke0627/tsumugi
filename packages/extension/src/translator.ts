import { detectLanguage, normalizeTerm, tokenizeEnglish } from "@tsumugi/core";
import { EN_JA, JA_EN } from "./dictionary.js";

export interface TranslateRequest {
  text: string;
  sourceLang?: "en" | "ja";
  targetLang?: "en" | "ja";
}

export interface TranslateResult {
  text: string;
  sourceLang: "en" | "ja";
  targetLang: "en" | "ja";
  backend: "chrome-translator" | "local-dictionary";
}

export interface TranslatorBackend {
  readonly name: TranslateResult["backend"];
  available(): Promise<boolean>;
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

function languagePair(request: TranslateRequest): { sourceLang: "en" | "ja"; targetLang: "en" | "ja" } {
  const sourceLang = request.sourceLang ?? detectLanguage(request.text);
  const targetLang = request.targetLang ?? (sourceLang === "en" ? "ja" : "en");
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

  async available(): Promise<boolean> {
    const api = getChromeTranslator();
    if (!api) return false;
    try {
      const status = await api.availability({ sourceLanguage: "en", targetLanguage: "ja" });
      return status === "available" || status === "downloadable" || status === "downloading";
    } catch {
      return false;
    }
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

  async available(): Promise<boolean> {
    return true;
  }

  async translate(request: TranslateRequest): Promise<TranslateResult> {
    const { sourceLang, targetLang } = languagePair(request);
    const text = sourceLang === "en" ? translateEnglish(request.text) : translateJapanese(request.text);
    return { text, sourceLang, targetLang, backend: this.name };
  }
}

function translateEnglish(text: string): string {
  const whole = EN_JA[normalizeTerm(text)];
  if (whole) return whole;
  const tokens = tokenizeEnglish(text);
  if (tokens.length === 0) return text;
  return tokens.map((token) => EN_JA[normalizeTerm(token)] ?? token).join(" / ");
}

function translateJapanese(text: string): string {
  const trimmed = text.trim();
  if (JA_EN[trimmed]) return JA_EN[trimmed];
  for (const [ja, en] of Object.entries(JA_EN)) {
    if (trimmed.includes(ja)) return en;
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

export async function translateWithChrome(request: TranslateRequest): Promise<TranslateResult> {
  const chrome = new ChromeTranslatorBackend();
  if (!(await chrome.available())) {
    throw new Error("Translator API unavailable");
  }
  return chrome.translate(request);
}

export async function translateText(
  request: TranslateRequest,
  backends: TranslatorBackend[] = [new ChromeTranslatorBackend(), new LocalDictionaryBackend()],
): Promise<TranslateResult> {
  for (const backend of backends) {
    if (!(await backend.available())) continue;
    try {
      return await backend.translate(request);
    } catch {
      // Try the next backend when on-device translation cannot start or fails.
    }
  }
  return new LocalDictionaryBackend().translate(request);
}
