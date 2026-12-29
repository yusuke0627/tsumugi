import type { LanguageCode } from "@tsumugi/core";
import { readChromeTranslatorAvailability, translateWithChrome } from "./translator.js";

chrome.runtime.onMessage.addListener((message: { target?: string; type?: string; payload?: { text?: string; sourceLang?: LanguageCode; contextBefore?: string; contextAfter?: string } }, _sender, sendResponse) => {
  if (message.target !== "offscreen") return;
  void handleOffscreenMessage(message)
    .then((payload) => sendResponse({ ok: true, payload }))
    .catch((error: unknown) => {
      const messageText = error instanceof Error ? error.message : "unknown error";
      sendResponse({ ok: false, error: messageText });
    });
  return true;
});

async function handleOffscreenMessage(message: {
  type?: string;
  payload?: { text?: string; sourceLang?: LanguageCode; contextBefore?: string; contextAfter?: string };
}): Promise<unknown> {
  if (message.type === "translator-availability") {
    const text = message.payload?.text?.trim();
    const availability = await readChromeTranslatorAvailability(
      text
        ? {
            text,
            ...(message.payload?.sourceLang !== undefined ? { sourceLang: message.payload.sourceLang } : {}),
            ...(message.payload?.contextBefore !== undefined
              ? { contextBefore: message.payload.contextBefore }
              : {}),
            ...(message.payload?.contextAfter !== undefined
              ? { contextAfter: message.payload.contextAfter }
              : {}),
          }
        : undefined,
    );
    return { available: availability !== "unavailable", availability };
  }
  if (message.type === "translate") {
    const text = message.payload?.text?.trim();
    if (!text) throw new Error("text is required");
    return translateWithChrome({
      text,
      ...(message.payload?.sourceLang !== undefined ? { sourceLang: message.payload.sourceLang } : {}),
      ...(message.payload?.contextBefore !== undefined
        ? { contextBefore: message.payload.contextBefore }
        : {}),
      ...(message.payload?.contextAfter !== undefined
        ? { contextAfter: message.payload.contextAfter }
        : {}),
    });
  }
  throw new Error("unsupported offscreen message");
}
