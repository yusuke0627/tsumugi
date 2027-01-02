import type { LanguageCode } from "@tsumugi/core";
import {
  NATIVE_HOST_NAME,
  SERVER_ORIGIN,
  type ChromeTranslatorAvailability,
  type RuntimeRequest,
  type TranslateBackendName,
} from "./protocol.js";
import {
  PHONE_ORIGIN_KEY,
  PHONE_TOKEN_KEY,
  readPhoneSettings,
  type PhoneTranslateSettings,
} from "./phone-settings.js";
import {
  ChromeTranslatorBackend,
  LocalDictionaryBackend,
  TranslationUnavailableError,
  languagePair,
  readChromeTranslatorAvailability,
  reviewTranslation,
  type TranslateResult,
} from "./translator.js";

const OFFSCREEN_PATH = "offscreen.html";
let creatingOffscreen: Promise<void> | null = null;

chrome.runtime.onMessage.addListener((message: RuntimeRequest & { target?: string }, _sender, sendResponse) => {
  if (message.target === "offscreen") return;
  void handleMessage(message)
    .then((payload) => sendResponse({ ok: true, payload }))
    .catch((error: unknown) => {
      const messageText = error instanceof Error ? error.message : "unknown error";
      sendResponse({ ok: false, error: messageText });
    });
  return true;
});

chrome.commands?.onCommand.addListener(async (command) => {
  if (
    command !== "translate-selection" &&
    command !== "toggle-parallel-reading" &&
    command !== "toggle-beside-reading"
  ) {
    return;
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type: command });
  } catch {
    return;
  }
});

async function handleMessage(message: RuntimeRequest): Promise<unknown> {
  switch (message.type) {
    case "health":
      return { ok: await pingServer() };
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
        const initial = await translateWithFallback(request);
        const result =
          initial.backend === "gcp-translate" ? initial : await reviewTranslation(initial, request);
        await chrome.storage.local.set({ lastTranslatorBackend: result.backend });
        return result;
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

async function translateWithFallback(request: {
  text: string;
  sourceLang?: LanguageCode;
  contextBefore?: string;
  contextAfter?: string;
}): Promise<TranslateResult> {
  const gcp = await translateWithGcp(request);
  if (gcp) return gcp;

  const chromeBackend = new ChromeTranslatorBackend();
  if (await chromeBackend.available(request)) {
    try {
      return await chromeBackend.translate(request);
    } catch {
      // Fall through to the offscreen document or local dictionary.
    }
  }

  try {
    const offscreen = await sendOffscreen<TranslateResult>({ type: "translate", payload: request });
    if (offscreen?.backend === "chrome-translator") return offscreen;
  } catch {
    // Fall through to the local dictionary.
  }

  const dictionary = new LocalDictionaryBackend();
  if (await dictionary.available(request)) {
    return dictionary.translate(request);
  }
  const pair = languagePair(request);
  throw new TranslationUnavailableError(pair.sourceLang, pair.targetLang);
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
  const gcpStatus = await readGcpTranslateStatus();
  if (gcpStatus) {
    return { backend: "gcp-translate", ready: true, availability: "available" };
  }
  const localAvailability = await readChromeTranslatorAvailability(request);
  if (localAvailability !== "unavailable") {
    return { backend: "chrome-translator", ready: true, availability: localAvailability };
  }
  try {
    const offscreen = await sendOffscreen<{
      available: boolean;
      availability: ChromeTranslatorAvailability;
    }>({ type: "translator-availability", ...(request ? { payload: request } : {}) });
    if (offscreen?.available) {
      return {
        backend: "chrome-translator",
        ready: true,
        availability: offscreen.availability,
      };
    }
  } catch {
    // Fall through to dictionary availability for this pair.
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
    const phone = await loadPhoneSettings();
    const result = (
      phone
        ? await phoneJson(phone, "/v1/translate", {
            text: request.text,
            sourceLang: pair.sourceLang,
            targetLang: pair.targetLang,
          })
        : await serverJson("/v1/translate", {
            text: request.text,
            sourceLang: pair.sourceLang,
            targetLang: pair.targetLang,
          })
    ) as Partial<TranslateResult>;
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
    const phone = await loadPhoneSettings();
    const status = (
      phone ? await phoneJson(phone, "/v1/translate-status") : await serverJson("/v1/translate-status")
    ) as {
      available?: boolean;
      backend?: string;
    };
    return status.available === true && status.backend === "gcp-translate";
  } catch {
    return false;
  }
}

async function loadPhoneSettings(): Promise<PhoneTranslateSettings | undefined> {
  try {
    const stored = await chrome.storage.local.get([PHONE_ORIGIN_KEY, PHONE_TOKEN_KEY]);
    return readPhoneSettings(stored);
  } catch {
    return undefined;
  }
}

async function phoneJson(
  settings: PhoneTranslateSettings,
  path: string,
  body?: unknown,
): Promise<unknown> {
  const init: RequestInit =
    body === undefined
      ? { method: "GET", headers: { authorization: `Bearer ${settings.token}` } }
      : {
          method: "POST",
          headers: {
            authorization: `Bearer ${settings.token}`,
            "content-type": "application/json",
          },
          body: JSON.stringify(body),
        };
  const response = await fetch(`${settings.origin}${path}`, init);
  if (!response.ok) {
    throw new Error(`phone translate ${response.status}`);
  }
  return response.json();
}

async function sendOffscreen<T>(message: {
  type: string;
  payload?: { text: string; sourceLang?: LanguageCode; contextBefore?: string; contextAfter?: string };
}): Promise<T | undefined> {
  await setupOffscreenDocument();
  const response = (await chrome.runtime.sendMessage({ ...message, target: "offscreen" })) as
    | { ok: true; payload: T }
    | { ok: false; error: string }
    | undefined;
  if (!response?.ok) {
    throw new Error(response && "error" in response ? response.error : "offscreen unavailable");
  }
  return response.payload;
}

async function setupOffscreenDocument(): Promise<void> {
  if (!chrome.offscreen) throw new Error("offscreen unavailable");
  if (await chrome.offscreen.hasDocument()) return;

  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }

  creatingOffscreen = chrome.offscreen.createDocument({
    url: OFFSCREEN_PATH,
    reasons: [chrome.offscreen.Reason.DOM_PARSER],
    justification: "Run Chrome's on-device Translator API in a document context.",
  });
  try {
    await creatingOffscreen;
  } finally {
    creatingOffscreen = null;
  }
}

let waking: Promise<boolean> | null = null;

async function serverJson(path: string, body?: unknown): Promise<unknown> {
  await ensureServer();
  const init: RequestInit =
    body === undefined
      ? { method: "GET" }
      : {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        };
  const response = await fetch(`${SERVER_ORIGIN}${path}`, init);
  if (!response.ok) {
    throw new Error(`server ${response.status}`);
  }
  return response.json();
}

async function ensureServer(): Promise<void> {
  if (await pingServer()) return;
  if (!waking) {
    waking = wakeServer().finally(() => {
      waking = null;
    });
  }
  const ok = await waking;
  if (!ok) throw new Error("local server is not running");
}

async function pingServer(): Promise<boolean> {
  const phone = await loadPhoneSettings();
  if (phone) {
    try {
      const response = await fetch(`${phone.origin}/health`);
      if (!response.ok) return false;
      const body = (await response.json()) as { ok?: boolean; service?: string };
      return body.ok === true && body.service === "tsumugi-translate";
    } catch {
      return false;
    }
  }
  try {
    const response = await fetch(`${SERVER_ORIGIN}/health`);
    if (!response.ok) return false;
    const body = (await response.json()) as { ok?: boolean; service?: string };
    return body.ok === true && body.service === "tsumugi";
  } catch {
    return false;
  }
}

async function wakeServer(): Promise<boolean> {
  if (!chrome.runtime.sendNativeMessage) return pingServer();
  try {
    const response = await chrome.runtime.sendNativeMessage(NATIVE_HOST_NAME, { type: "ensure-running" });
    if (response && typeof response === "object" && "ok" in response && response.ok) {
      return pingServer();
    }
  } catch {
    // Native host is not installed yet.
  }
  return pingServer();
}
