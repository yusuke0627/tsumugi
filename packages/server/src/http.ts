import http from "node:http";
import {
  cleanArticleText,
  collectCandidateLemmas,
  isArticlePage,
  isLanguageCode,
  resolveSourceLanguage,
  targetLanguageFor,
  usesEnglishLearning,
  matchReappearances,
  selectSubtleHints,
  surroundingContext,
  type LanguageCode,
} from "@tsumugi/core";
import type { TsumugiStore } from "./db.js";
import { renderStudyPackHtml } from "./export-html.js";
import {
  GcpTranslateError,
  createDefaultTranslateService,
  parseTranslateRequest,
  type TranslateService,
} from "./gcp-translate.js";

const MAX_BODY_BYTES = 1_000_000;

export function createTsumugiServer(
  store: TsumugiStore,
  translator: TranslateService = createDefaultTranslateService(),
): http.Server {
  return http.createServer(async (req, res) => {
    try {
      await handleRequest(store, translator, req, res);
    } catch (error) {
      const message = error instanceof Error ? error.message : "internal error";
      sendJson(res, 500, { error: message });
    }
  });
}

async function handleRequest(
  store: TsumugiStore,
  translator: TranslateService,
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  setCors(res);
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url ?? "/", "http://127.0.0.1");

  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(res, 200, { ok: true, service: "tsumugi" });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/translate-status") {
    sendJson(res, 200, await translator.status());
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/translate") {
    try {
      const body = await readJson(req);
      const request = parseTranslateRequest(body);
      sendJson(res, 200, await translator.translate(request));
    } catch (error) {
      if (error instanceof GcpTranslateError) {
        sendJson(res, error.status, { error: error.message });
        return;
      }
      sendJson(res, 503, { error: "gcp unavailable" });
      return;
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/articles") {
    const body = await readJson(req);
    const articleUrl = requiredString(body, "url");
    const title = requiredString(body, "title");
    const text = cleanArticleText(requiredString(body, "body"));
    const dwellMs = optionalNumber(body, "dwellMs") ?? 0;
    if (!isArticlePage({ url: articleUrl, title, body: text })) {
      sendJson(res, 200, { skipped: true });
      return;
    }
    const article = store.saveArticle({ url: articleUrl, title, body: text, dwellMs });
    if (usesEnglishLearning(text)) {
      store.recordEncounters(articleUrl, collectCandidateLemmas(text), text.slice(0, 240));
    }
    sendJson(res, 200, { article });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/articles") {
    sendJson(res, 200, { articles: store.listArticles() });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/translations") {
    const body = await readJson(req);
    const sourceText = requiredString(body, "sourceText");
    const translatedText = requiredString(body, "translatedText");
    const pageUrl = requiredString(body, "url");
    const contextBefore = optionalString(body, "contextBefore") ?? "";
    const contextAfter = optionalString(body, "contextAfter") ?? "";
    const sourceLang =
      optionalLang(body, "sourceLang") ??
      resolveSourceLanguage(sourceText, [contextBefore, contextAfter].filter(Boolean).join(" "));
    const targetLang = optionalLang(body, "targetLang") ?? targetLanguageFor(sourceLang);
    const log = store.saveTranslation({
      url: pageUrl,
      sourceText,
      translatedText,
      sourceLang,
      targetLang,
      contextBefore,
      contextAfter,
    });
    sendJson(res, 200, { translation: log });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/translations") {
    const limit = Number.parseInt(url.searchParams.get("limit") ?? "20", 10);
    sendJson(res, 200, { translations: store.listTranslations(Number.isFinite(limit) ? limit : 20) });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/vocab") {
    sendJson(res, 200, { vocab: store.listVocab() });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/page-hints") {
    const body = await readJson(req);
    const pageUrl = requiredString(body, "url");
    const text = requiredString(body, "text");
    if (!isArticlePage({ url: pageUrl, body: text }) || !usesEnglishLearning(text)) {
      sendJson(res, 200, { hints: [], reappearances: [] });
      return;
    }
    const vocab = store.listVocab();
    sendJson(res, 200, {
      hints: selectSubtleHints(text, vocab, pageUrl),
      reappearances: matchReappearances(text, vocab, pageUrl),
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/context") {
    const body = await readJson(req);
    const text = requiredString(body, "text");
    const start = requiredNumber(body, "start");
    const end = requiredNumber(body, "end");
    sendJson(res, 200, surroundingContext(text, start, end));
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/export") {
    sendJson(res, 200, store.exportPack());
    return;
  }

  if (req.method === "GET" && url.pathname === "/export") {
    sendHtml(res, 200, renderStudyPackHtml(store.exportPack()));
    return;
  }

  sendJson(res, 404, { error: "not found" });
}

function setCors(res: http.ServerResponse): void {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "content-type");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

function sendHtml(res: http.ServerResponse, status: number, body: string): void {
  res.writeHead(status, {
    "content-type": "text/html; charset=utf-8",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

async function readJson(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > MAX_BODY_BYTES) {
      throw new Error("request body too large");
    }
    chunks.push(buf);
  }
  if (chunks.length === 0) return {};
  const raw = Buffer.concat(chunks).toString("utf8");
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("JSON object required");
  }
  return parsed as Record<string, unknown>;
}

function requiredString(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${key} is required`);
  }
  return value;
}

function optionalString(body: Record<string, unknown>, key: string): string | undefined {
  const value = body[key];
  return typeof value === "string" ? value : undefined;
}

function requiredNumber(body: Record<string, unknown>, key: string): number {
  const value = body[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${key} must be a number`);
  }
  return value;
}

function optionalNumber(body: Record<string, unknown>, key: string): number | undefined {
  const value = body[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function optionalLang(body: Record<string, unknown>, key: string): LanguageCode | undefined {
  const value = body[key];
  return isLanguageCode(value) ? value : undefined;
}
