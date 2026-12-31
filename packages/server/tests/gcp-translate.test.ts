import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  GcpTranslateClient,
  GcpTranslateError,
  createDefaultTranslateService,
  parseTranslateRequest,
} from "../src/gcp-translate.ts";

afterEach(() => {
  delete process.env.TSUMUGI_GCP_TRANSLATE;
  delete process.env.TSUMUGI_GCP_PROJECT;
  delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
});

describe("parseTranslateRequest", () => {
  it("defaults English selections to Japanese", () => {
    expect(parseTranslateRequest({ text: "catastrophic" })).toEqual({
      text: "catastrophic",
      sourceLang: "en",
      targetLang: "ja",
    });
  });
});

describe("GcpTranslateClient", () => {
  it("prefers the translation LLM and returns its Japanese text", async () => {
    const calls: string[] = [];
    const client = new GcpTranslateClient({
      getAccessToken: async () => "token",
      getProjectId: async () => "tsumugi-translate",
      fetchImpl: async (input, init) => {
        const body = JSON.parse(String(init?.body)) as { model?: string };
        calls.push(body.model ?? "");
        expect(String(input)).toContain("/v3/projects/tsumugi-translate/");
        expect(init?.headers).toMatchObject({
          authorization: "Bearer token",
        });
        return new Response(
          JSON.stringify({ translations: [{ translatedText: "壊滅的な" }] }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });

    await expect(client.status()).resolves.toEqual({
      available: true,
      backend: "gcp-translate",
    });
    await expect(
      client.translate({ text: "catastrophic", sourceLang: "en", targetLang: "ja" }),
    ).resolves.toMatchObject({
      text: "壊滅的な",
      backend: "gcp-translate",
      model: "general/translation-llm",
    });
    expect(calls).toEqual([
      "projects/tsumugi-translate/locations/global/models/general/translation-llm",
    ]);
  });

  it("falls back to NMT when the quality model is unavailable", async () => {
    const calls: string[] = [];
    const client = new GcpTranslateClient({
      getAccessToken: async () => "token",
      getProjectId: async () => "tsumugi-translate",
      fetchImpl: async (_input, init) => {
        const body = JSON.parse(String(init?.body)) as { model?: string };
        calls.push(body.model ?? "");
        if (body.model?.includes("translation-llm")) {
          return new Response("nope", { status: 400 });
        }
        return new Response(
          JSON.stringify({ translations: [{ translatedText: "壊滅的な" }] }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });

    await expect(
      client.translate({ text: "catastrophic", sourceLang: "en", targetLang: "ja" }),
    ).resolves.toMatchObject({
      text: "壊滅的な",
      model: "general/nmt",
    });
    expect(calls).toEqual([
      "projects/tsumugi-translate/locations/global/models/general/translation-llm",
      "projects/tsumugi-translate/locations/global/models/general/nmt",
    ]);
  });

  it("reports unavailable when ADC cannot issue a token", async () => {
    const client = new GcpTranslateClient({
      getAccessToken: async () => {
        throw new Error("no adc");
      },
      getProjectId: async () => "tsumugi-translate",
    });
    await expect(client.status()).resolves.toEqual({ available: false, backend: null });
    await expect(
      client.translate({ text: "catastrophic", sourceLang: "en", targetLang: "ja" }),
    ).rejects.toBeInstanceOf(GcpTranslateError);
  });
});

describe("createDefaultTranslateService", () => {
  it("stays unavailable when GCP translation is turned off", async () => {
    process.env.TSUMUGI_GCP_TRANSLATE = "0";
    const service = createDefaultTranslateService();
    await expect(service.status()).resolves.toEqual({ available: false, backend: null });
  });

  it("does not put ADC secrets into translate-status", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "tsumugi-adc-"));
    const adcPath = path.join(dir, "adc.json");
    await writeFile(
      adcPath,
      JSON.stringify({
        type: "authorized_user",
        quota_project_id: "tsumugi-translate",
        client_secret: "must-not-leak",
      }),
    );
    process.env.GOOGLE_APPLICATION_CREDENTIALS = adcPath;
    const service = createDefaultTranslateService();
    const status = await service.status();
    expect(status).toEqual(
      status.available
        ? { available: true, backend: "gcp-translate" }
        : { available: false, backend: null },
    );
    expect(JSON.stringify(status)).not.toContain("must-not-leak");
  });
});
