import {
  PHONE_ORIGIN_KEY,
  PHONE_TOKEN_KEY,
  hostPermissionForOrigin,
  parsePhoneOrigin,
  parsePhoneToken,
  readPhoneSettings,
} from "./phone-settings.js";
import type { RecentTranslationsResponse, TranslatorStatusResponse } from "./protocol.js";

const statusEl = document.getElementById("status");
const translatorEl = document.getElementById("translator");
const logsEl = document.getElementById("logs");
const originEl = document.getElementById("phone-origin");
const tokenEl = document.getElementById("phone-token");
const phoneStatusEl = document.getElementById("phone-status");
const saveEl = document.getElementById("phone-save");
const clearEl = document.getElementById("phone-clear");

void refresh();
void loadPhoneForm();

saveEl?.addEventListener("click", () => {
  void savePhoneSettings();
});
clearEl?.addEventListener("click", () => {
  void clearPhoneSettings();
});

async function refresh(): Promise<void> {
  const health = await send<{ ok: boolean }>({ type: "health" });
  if (!statusEl) return;
  if (health?.ok) {
    statusEl.textContent = "翻訳サーバーに接続済み";
    statusEl.className = "ok";
  } else {
    statusEl.textContent = "サーバー未接続";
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

async function loadPhoneForm(): Promise<void> {
  const stored = await chrome.storage.local.get([PHONE_ORIGIN_KEY, PHONE_TOKEN_KEY]);
  const settings = readPhoneSettings(stored);
  if (originEl instanceof HTMLInputElement) {
    originEl.value = settings?.origin ?? "";
  }
  if (phoneStatusEl) {
    phoneStatusEl.textContent = settings
      ? `電話向け: ${settings.origin}`
      : "未設定なら、この端末の 127.0.0.1 を使います";
  }
}

async function savePhoneSettings(): Promise<void> {
  const origin = originEl instanceof HTMLInputElement ? parsePhoneOrigin(originEl.value) : undefined;
  const token = tokenEl instanceof HTMLInputElement ? parsePhoneToken(tokenEl.value) : undefined;
  if (!origin || !token) {
    if (phoneStatusEl) phoneStatusEl.textContent = "住所と 16 文字以上のトークンが必要です";
    return;
  }
  const granted = await chrome.permissions.request({ origins: [hostPermissionForOrigin(origin)] });
  if (!granted) {
    if (phoneStatusEl) phoneStatusEl.textContent = "その住所への接続が許可されませんでした";
    return;
  }
  await chrome.storage.local.set({
    [PHONE_ORIGIN_KEY]: origin,
    [PHONE_TOKEN_KEY]: token,
  });
  if (tokenEl instanceof HTMLInputElement) tokenEl.value = "";
  if (phoneStatusEl) phoneStatusEl.textContent = `電話向け: ${origin}`;
  await refresh();
}

async function clearPhoneSettings(): Promise<void> {
  await chrome.storage.local.remove([PHONE_ORIGIN_KEY, PHONE_TOKEN_KEY]);
  if (originEl instanceof HTMLInputElement) originEl.value = "";
  if (tokenEl instanceof HTMLInputElement) tokenEl.value = "";
  if (phoneStatusEl) phoneStatusEl.textContent = "未設定なら、この端末の 127.0.0.1 を使います";
  await refresh();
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
