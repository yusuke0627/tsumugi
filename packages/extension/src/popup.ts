import type { RecentTranslationsResponse, TranslatorStatusResponse } from "./protocol.js";

const statusEl = document.getElementById("status");
const translatorEl = document.getElementById("translator");
const logsEl = document.getElementById("logs");

void refresh();

async function refresh(): Promise<void> {
  const health = await send<{ ok: boolean }>({ type: "health" });
  if (!statusEl) return;
  if (health?.ok) {
    statusEl.textContent = "ローカルサーバーに接続済み";
    statusEl.className = "ok";
  } else {
    statusEl.textContent = "サーバー未接続（npm run setup:local）";
    statusEl.className = "ng";
  }

  const translator = await send<TranslatorStatusResponse>({ type: "translator-status" });
  if (translatorEl) {
    translatorEl.textContent =
      translator?.backend === "gcp-translate"
        ? "翻訳: Google Cloud"
        : translator?.backend === "chrome-translator"
          ? "翻訳: オンデバイス"
          : "翻訳: 内蔵辞書（フォールバック）";
  }

  const recent = await send<RecentTranslationsResponse>({ type: "recent-translations" });
  if (!logsEl) return;
  logsEl.replaceChildren();
  const items = recent?.translations ?? [];
  if (items.length === 0) {
    const empty = document.createElement("li");
    empty.textContent = "まだ翻訳ログはありません";
    logsEl.append(empty);
    return;
  }
  for (const item of items) {
    const li = document.createElement("li");
    const term = document.createElement("div");
    term.className = "term";
    term.textContent = `${item.sourceText} → ${item.translatedText}`;
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = item.url;
    li.append(term, meta);
    logsEl.append(li);
  }
}

async function send<T>(message: { type: string }): Promise<T | undefined> {
  try {
    const response = (await chrome.runtime.sendMessage(message)) as
      | { ok: true; payload: T }
      | { ok: false; error: string };
    if (!response?.ok) return undefined;
    return response.payload;
  } catch {
    return undefined;
  }
}
