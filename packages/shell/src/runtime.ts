import type { LanguageCode } from "@tsumugi/core";
import { resolveConfig, serverOrigin } from "@tsumugi/server";
import type {
  ChromeTranslatorAvailability,
  RuntimeRequest,
  TranslateBackendName,
} from "../../extension/src/protocol.js";
import {
  LocalDictionaryBackend,
  TranslationUnavailableError,
  languagePair,
  reviewTranslation,
  type TranslateResult,
} from "../../extension/src/translator.js";

export function shellServerOrigin(): string {
  return serverOrigin(resolveConfig());
}

export async function handleShellMessage(message: RuntimeRequest): Promise<unknown> {
  switch (message.type) {
    case "health":
      return serverJson("/health");
    case "save-article":
      return serverJson("/v1/articles", message.payload);
    case "save-translation":
      return serverJson("/v1/translations", message.payload);
    case "page-hints":
      return serverJson("/v1/page-hints", message.payload);
    case "recent-translations":
      return serverJson("/v1/translations?limit=8");
    case "translate": {
      const request = {
        text: message.payload.text,
        ...(message.payload.sourceLang !== undefined ? { sourceLang: message.payload.sourceLang } : {}),
        ...(message.payload.contextBefore !== undefined
          ? { contextBefore: message.payload.contextBefore }
          : {}),
        ...(message.payload.contextAfter !== undefined
          ? { contextAfter: message.payload.contextAfter }
          : {}),
      };
      try {
        const dictionary = new LocalDictionaryBackend();
        if (!(await dictionary.available(request))) {
          const pair = languagePair(request);
          throw new TranslationUnavailableError(pair.sourceLang, pair.targetLang);
        }
        const initial = await dictionary.translate(request);
        return await reviewTranslation(initial, request);
      } catch (error) {
        if (error instanceof TranslationUnavailableError) {
          return { failed: true, sourceLang: error.sourceLang, targetLang: error.targetLang };
        }
        const pair = languagePair(request);
        return { failed: true, sourceLang: pair.sourceLang, targetLang: pair.targetLang };
      }
    }
    case "translator-status":
      return probeTranslatorStatus(message.payload);
    default:
      throw new Error("unsupported message");
  }
}

async function probeTranslatorStatus(payload?: {
  text?: string;
  sourceLang?: LanguageCode;
  contextBefore?: string;
  contextAfter?: string;
}): Promise<{
  backend: TranslateBackendName;
  ready: boolean;
  availability: ChromeTranslatorAvailability;
}> {
  const text = payload?.text?.trim();
  const request = text
    ? {
        text,
        ...(payload?.sourceLang !== undefined ? { sourceLang: payload.sourceLang } : {}),
        ...(payload?.contextBefore !== undefined ? { contextBefore: payload.contextBefore } : {}),
        ...(payload?.contextAfter !== undefined ? { contextAfter: payload.contextAfter } : {}),
      }
    : undefined;
  const dictionary = new LocalDictionaryBackend();
  if (await dictionary.available(request)) {
    return { backend: "local-dictionary", ready: true, availability: "unavailable" };
  }
  return { backend: "local-dictionary", ready: false, availability: "unavailable" };
}

async function serverJson(path: string, body?: unknown): Promise<unknown> {
  const origin = shellServerOrigin();
  const init: RequestInit =
    body === undefined
      ? { method: "GET" }
      : {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        };
  const response = await fetch(`${origin}${path}`, init);
  if (!response.ok) {
    throw new Error(`server ${response.status}`);
  }
  return response.json();
}

export type { TranslateResult };
