import { mkdtemp, readFile, stat } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveConfig } from "../src/config.ts";
import {
  unavailableTranslateService,
  type TranslateService,
} from "../src/gcp-translate.ts";
import {
  resolvePhoneTranslateConfig,
  resolveTranslateToken,
} from "../src/phone-config.ts";
import { createPhoneTranslateServer } from "../src/phone-http.ts";

const servers: http.Server[] = [];
const TOKEN = "phone-translate-token";

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        }),
    ),
  );
});

async function startPhoneServer(
  translator: TranslateService = fakeTranslator(),
): Promise<string> {
  const server = createPhoneTranslateServer(translator, TOKEN);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("expected TCP address");
  return `http://127.0.0.1:${address.port}`;
}

function fakeTranslator(): TranslateService {
  return {
    async status() {
      return { available: true, backend: "gcp-translate" };
    },
    async translate(request) {
      return {
        text: request.text === "catastrophic" ? "壊滅的な" : `訳:${request.text}`,
        sourceLang: request.sourceLang,
        targetLang: request.targetLang,
        backend: "gcp-translate",
        model: "general/translation-llm",
      };
    },
  };
}

async function json(
  baseUrl: string,
  pathname: string,
  init?: RequestInit,
): Promise<{ status: number; body: any }> {
  const response = await fetch(`${baseUrl}${pathname}`, init);
  return { status: response.status, body: await response.json() };
}

describe("resolveConfig", () => {
  it("still rejects a public bind for the PC server", () => {
    expect(() => resolveConfig({ TSUMUGI_HOST: "0.0.0.0" })).toThrow(/loopback/);
  });
});

describe("resolvePhoneTranslateConfig", () => {
  it("stays off unless phone translate is enabled", async () => {
    await expect(resolvePhoneTranslateConfig({})).resolves.toBeNull();
  });

  it("reads a token from the environment when phone translate is enabled", async () => {
    await expect(
      resolvePhoneTranslateConfig({
        TSUMUGI_PHONE_TRANSLATE: "1",
        TSUMUGI_TRANSLATE_TOKEN: TOKEN,
        TSUMUGI_PHONE_HOST: "127.0.0.1",
        TSUMUGI_PHONE_PORT: "17322",
      }),
    ).resolves.toEqual({ host: "127.0.0.1", port: 17322, token: TOKEN });
  });

  it("creates a private token file when none is configured", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "tsumugi-phone-token-"));
    const tokenPath = path.join(dir, "phone-translate-token");
    const token = await resolveTranslateToken({ TSUMUGI_TRANSLATE_TOKEN_PATH: tokenPath });
    expect(token.length).toBeGreaterThanOrEqual(16);
    expect((await readFile(tokenPath, "utf8")).trim()).toBe(token);
    expect((await stat(tokenPath)).mode & 0o777).toBe(0o600);
  });
});

describe("phone translate server", () => {
  it("returns health without a token and hides study routes", async () => {
    const baseUrl = await startPhoneServer();
    const health = await json(baseUrl, "/health");
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ ok: true, service: "tsumugi-translate" });

    const articles = await json(baseUrl, "/v1/articles", {
      headers: { authorization: `Bearer ${TOKEN}` },
    });
    expect(articles.status).toBe(404);

    const exported = await fetch(`${baseUrl}/export`, {
      headers: { authorization: `Bearer ${TOKEN}` },
    });
    expect(exported.status).toBe(404);
  });

  it("rejects translation without the shared token", async () => {
    const baseUrl = await startPhoneServer();
    const denied = await json(baseUrl, "/v1/translate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "catastrophic", sourceLang: "en", targetLang: "ja" }),
    });
    expect(denied.status).toBe(401);
    expect(denied.body.error).toBe("unauthorized");
  });

  it("translates with the shared token and hides credentials", async () => {
    const baseUrl = await startPhoneServer();
    const status = await json(baseUrl, "/v1/translate-status", {
      headers: { authorization: `Bearer ${TOKEN}` },
    });
    expect(status.status).toBe(200);
    expect(status.body).toEqual({ available: true, backend: "gcp-translate" });

    const translated = await json(baseUrl, "/v1/translate", {
      method: "POST",
      headers: {
        authorization: `Bearer ${TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ text: "catastrophic", sourceLang: "en", targetLang: "ja" }),
    });
    expect(translated.status).toBe(200);
    expect(translated.body.text).toBe("壊滅的な");
    expect(translated.body.backend).toBe("gcp-translate");
    expect(JSON.stringify(translated.body)).not.toMatch(/token|refresh_token|client_secret/i);
    expect(JSON.stringify(translated.body)).not.toContain(TOKEN);
  });

  it("returns 503 when GCP translation is unavailable", async () => {
    const baseUrl = await startPhoneServer(unavailableTranslateService());
    const translated = await json(baseUrl, "/v1/translate", {
      method: "POST",
      headers: {
        authorization: `Bearer ${TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ text: "catastrophic" }),
    });
    expect(translated.status).toBe(503);
    expect(translated.body.error).toBe("gcp unavailable");
  });
});
