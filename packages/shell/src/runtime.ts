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

export async function handleShellMessage(message: RuntimeRequest, pageUrl?: string): Promise<unknown> {
  const request = withPageUrl(message, pageUrl);
  switch (request.type) {
    case "health":
      return serverJson("/health");
    case "save-article":
      return serverJson("/v1/articles", request.payload);
    case "save-translation":
      return serverJson("/v1/translations", request.payload);
    case "page-hints":
      return serverJson("/v1/page-hints", request.payload);
    case "recent-translations":
      return serverJson("/v1/translations?limit=8");
    case "translate": {
      const translateRequest = {
        text: request.payload.text,
        ...(request.payload.sourceLang !== undefined ? { sourceLang: request.payload.sourceLang } : {}),
        ...(request.payload.contextBefore !== undefined
          ? { contextBefore: request.payload.contextBefore }
          : {}),
        ...(request.payload.contextAfter !== undefined
          ? { contextAfter: request.payload.contextAfter }
          : {}),
      };
      try {
        const gcp = await translateWithGcp(translateRequest);
        if (gcp) return gcp;
        const dictionary = new LocalDictionaryBackend();
        if (!(await dictionary.available(translateRequest))) {
          const pair = languagePair(translateRequest);
          throw new TranslationUnavailableError(pair.sourceLang, pair.targetLang);
        }
        const initial = await dictionary.translate(translateRequest);
        return await reviewTranslation(initial, translateRequest);
      } catch (error) {
        if (error instanceof TranslationUnavailableError) {
          return { failed: true, sourceLang: error.sourceLang, targetLang: error.targetLang };
        }
        const pair = languagePair(translateRequest);
        return { failed: true, sourceLang: pair.sourceLang, targetLang: pair.targetLang };
      }
    }
    case "translator-status":
      return probeTranslatorStatus(request.payload);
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
  if (await readGcpTranslateStatus()) {
    return { backend: "gcp-translate", ready: true, availability: "available" };
  }
  const dictionary = new LocalDictionaryBackend();
  if (await dictionary.available(request)) {
    return { backend: "local-dictionary", ready: true, availability: "unavailable" };
  }
  return { backend: "local-dictionary", ready: false, availability: "unavailable" };
}

async function translateWithGcp(request: {
  text: string;
  sourceLang?: LanguageCode;
  contextBefore?: string;
  contextAfter?: string;
}): Promise<TranslateResult | undefined> {
  try {
    const pair = languagePair(request);
    const result = (await serverJson("/v1/translate", {
      text: request.text,
      sourceLang: pair.sourceLang,
      targetLang: pair.targetLang,
    })) as Partial<TranslateResult>;
    if (result.backend !== "gcp-translate" || !result.text) return undefined;
    return {
      text: result.text,
      sourceLang: result.sourceLang ?? pair.sourceLang,
      targetLang: result.targetLang ?? pair.targetLang,
      backend: "gcp-translate",
    };
  } catch {
    return undefined;
  }
}

async function readGcpTranslateStatus(): Promise<boolean> {
  try {
    const status = (await serverJson("/v1/translate-status")) as {
      available?: boolean;
      backend?: string;
    };
    return status.available === true && status.backend === "gcp-translate";
  } catch {
    return false;
  }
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

function withPageUrl(message: RuntimeRequest, pageUrl?: string): RuntimeRequest {
  if (!pageUrl) return message;
  if (message.type === "save-article") {
    return { type: "save-article", payload: { ...message.payload, url: pageUrl } };
  }
  if (message.type === "save-translation") {
    return { type: "save-translation", payload: { ...message.payload, url: pageUrl } };
  }
  if (message.type === "page-hints") {
    return { type: "page-hints", payload: { ...message.payload, url: pageUrl } };
  }
  return message;
}

export type { TranslateResult };
