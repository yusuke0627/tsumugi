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

function getChromeTranslator(): ChromeTranslatorStatic | undefined {
  const candidate = (globalThis as { Translator?: ChromeTranslatorStatic }).Translator;
  return candidate;
}

function languagePair(request: TranslateRequest): { sourceLang: "en" | "ja"; targetLang: "en" | "ja" } {
  const sourceLang = request.sourceLang ?? detectLanguage(request.text);
  const targetLang = request.targetLang ?? (sourceLang === "en" ? "ja" : "en");
  return { sourceLang, targetLang };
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
    const translator = await api.create({ sourceLanguage: sourceLang, targetLanguage: targetLang });
    const text = await translator.translate(request.text);
    return { text, sourceLang, targetLang, backend: this.name };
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

export async function translateText(request: TranslateRequest): Promise<TranslateResult> {
  const translator = await createTranslator();
  return translator.translate(request);
}
