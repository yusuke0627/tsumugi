import type { LanguageCode } from "@tsumugi/core";

export const SERVER_ORIGIN = "http://127.0.0.1:17321";
export const NATIVE_HOST_NAME = "dev.tsumugi.server";

export type TranslateBackendName = "gcp-translate" | "chrome-translator" | "local-dictionary";

export type ChromeTranslatorAvailability =
  | "unavailable"
  | "downloadable"
  | "downloading"
  | "available";

export type RuntimeRequest =
  | { type: "health" }
  | { type: "save-article"; payload: { url: string; title: string; body: string; dwellMs: number } }
  | {
      type: "save-translation";
      payload: {
        url: string;
        sourceText: string;
        translatedText: string;
        sourceLang: LanguageCode;
        targetLang: LanguageCode;
        contextBefore: string;
        contextAfter: string;
      };
    }
  | { type: "page-hints"; payload: { url: string; text: string } }
  | { type: "recent-translations" }
  | { type: "translate"; payload: { text: string; sourceLang?: LanguageCode; contextBefore?: string; contextAfter?: string } }
  | {
      type: "translator-status";
      payload?: { text?: string; sourceLang?: LanguageCode; contextBefore?: string; contextAfter?: string };
    };

export interface HealthResponse {
  ok: boolean;
}

export interface RecentTranslationsResponse {
  translations: Array<{
    sourceText: string;
    translatedText: string;
    url: string;
    createdAt: string;
  }>;
}

export interface TranslatorStatusResponse {
  backend: TranslateBackendName;
  ready: boolean;
  availability: ChromeTranslatorAvailability;
}

export type TranslateResponse =
  | {
      failed?: false;
      text: string;
      sourceLang: LanguageCode;
      targetLang: LanguageCode;
      backend: TranslateBackendName;
    }
  | {
      failed: true;
      sourceLang: LanguageCode;
      targetLang: LanguageCode;
    };
