export const SERVER_ORIGIN = "http://127.0.0.1:17321";
export const NATIVE_HOST_NAME = "dev.tsumugi.server";

export type TranslateBackendName = "chrome-translator" | "local-dictionary";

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
        sourceLang: "en" | "ja";
        targetLang: "en" | "ja";
        contextBefore: string;
        contextAfter: string;
      };
    }
  | { type: "page-hints"; payload: { url: string; text: string } }
  | { type: "recent-translations" }
  | { type: "translate"; payload: { text: string; contextBefore?: string; contextAfter?: string } }
  | { type: "translator-status" };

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

export interface TranslateResponse {
  text: string;
  sourceLang: "en" | "ja";
  targetLang: "en" | "ja";
  backend: TranslateBackendName;
}
