import { createHash, timingSafeEqual } from "node:crypto";
import http from "node:http";
import {
  GcpTranslateError,
  parseTranslateRequest,
  type TranslateService,
} from "./gcp-translate.js";

const MAX_BODY_BYTES = 1_000_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 240;

export function createPhoneTranslateServer(
  translator: TranslateService,
  token: string,
): http.Server {
  const limiter = new RequestLimiter(RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS);
  return http.createServer(async (req, res) => {
    try {
      await handlePhoneRequest(translator, token, limiter, req, res);
    } catch (error) {
      const message = error instanceof Error ? error.message : "internal error";
      sendJson(res, 500, { error: message });
    }
  });
}

async function handlePhoneRequest(
  translator: TranslateService,
  token: string,
  limiter: RequestLimiter,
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
    sendJson(res, 200, { ok: true, service: "tsumugi-translate" });
    return;
  }

  if (!authorize(req, token)) {
    sendJson(res, 401, { error: "unauthorized" });
    return;
  }

  if (!limiter.allow(clientKey(req))) {
    sendJson(res, 429, { error: "rate limited" });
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
    }
    return;
  }

  sendJson(res, 404, { error: "not found" });
}

function authorize(req: http.IncomingMessage, token: string): boolean {
  const header = req.headers.authorization;
  if (typeof header !== "string") return false;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  if (!match?.[1]) return false;
  return tokensEqual(match[1], token);
}

function tokensEqual(left: string, right: string): boolean {
  const leftHash = createHash("sha256").update(left).digest();
  const rightHash = createHash("sha256").update(right).digest();
  return timingSafeEqual(leftHash, rightHash);
}

function clientKey(req: http.IncomingMessage): string {
  return req.socket.remoteAddress ?? "unknown";
}

class RequestLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}

  allow(key: string, now = Date.now()): boolean {
    const recent = (this.hits.get(key) ?? []).filter((stamp) => now - stamp < this.windowMs);
    if (recent.length >= this.max) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    return true;
  }
}

function setCors(res: http.ServerResponse): void {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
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
