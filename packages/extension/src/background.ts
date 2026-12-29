import {
  NATIVE_HOST_NAME,
  SERVER_ORIGIN,
  type ChromeTranslatorAvailability,
  type RuntimeRequest,
  type TranslateBackendName,
} from "./protocol.js";
import {
  ChromeTranslatorBackend,
  LocalDictionaryBackend,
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

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "translate-selection") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  await chrome.tabs.sendMessage(tab.id, { type: "translate-selection" });
});

async function handleMessage(message: RuntimeRequest): Promise<unknown> {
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
      const initial = await translateWithFallback(message.payload.text);
      const request = {
        text: message.payload.text,
        ...(message.payload.contextBefore !== undefined
          ? { contextBefore: message.payload.contextBefore }
          : {}),
        ...(message.payload.contextAfter !== undefined
          ? { contextAfter: message.payload.contextAfter }
          : {}),
      };
      const result = await reviewTranslation(initial, request);
      await chrome.storage.local.set({ lastTranslatorBackend: result.backend });
      return result;
    }
    case "translator-status":
      return probeTranslatorStatus();
    default:
      throw new Error("unsupported message");
  }
}

async function translateWithFallback(text: string): Promise<TranslateResult> {
  const chromeBackend = new ChromeTranslatorBackend();
  if (await chromeBackend.available()) {
    try {
      return await chromeBackend.translate({ text });
    } catch {
      // Fall through to the offscreen document or local dictionary.
    }
  }

  try {
    const offscreen = await sendOffscreen<TranslateResult>({ type: "translate", payload: { text } });
    if (offscreen?.backend === "chrome-translator") return offscreen;
  } catch {
    // Fall through to the local dictionary.
  }

  return new LocalDictionaryBackend().translate({ text });
}

async function probeTranslatorStatus(): Promise<{
  backend: TranslateBackendName;
  ready: boolean;
  availability: ChromeTranslatorAvailability;
}> {
  const localAvailability = await readChromeTranslatorAvailability();
  if (localAvailability !== "unavailable") {
    return { backend: "chrome-translator", ready: true, availability: localAvailability };
  }
  try {
    const offscreen = await sendOffscreen<{
      available: boolean;
      availability: ChromeTranslatorAvailability;
    }>({ type: "translator-availability" });
    if (offscreen?.available) {
      return {
        backend: "chrome-translator",
        ready: true,
        availability: offscreen.availability,
      };
    }
  } catch {
    // Dictionary fallback is always ready.
  }
  return { backend: "local-dictionary", ready: true, availability: "unavailable" };
}

async function sendOffscreen<T>(message: { type: string; payload?: { text: string } }): Promise<T | undefined> {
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
