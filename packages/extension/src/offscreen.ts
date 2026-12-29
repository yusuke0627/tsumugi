import { readChromeTranslatorAvailability, translateWithChrome } from "./translator.js";

chrome.runtime.onMessage.addListener((message: { target?: string; type?: string; payload?: { text?: string } }, _sender, sendResponse) => {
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
  payload?: { text?: string };
}): Promise<unknown> {
  if (message.type === "translator-availability") {
    const availability = await readChromeTranslatorAvailability();
    return { available: availability !== "unavailable", availability };
  }
  if (message.type === "translate") {
    const text = message.payload?.text?.trim();
    if (!text) throw new Error("text is required");
    return translateWithChrome({ text });
  }
  throw new Error("unsupported offscreen message");
}
