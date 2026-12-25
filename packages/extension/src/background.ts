import { SERVER_ORIGIN, type RuntimeRequest } from "./protocol.js";
import { translateText } from "./translator.js";

chrome.runtime.onMessage.addListener((message: RuntimeRequest, _sender, sendResponse) => {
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
    case "translate":
      return translateText({ text: message.payload.text });
    default:
      throw new Error("unsupported message");
  }
}

async function serverJson(path: string, body?: unknown): Promise<unknown> {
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
