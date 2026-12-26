import { afterEach, describe, expect, it } from "vitest";
import {
  ChromeTranslatorBackend,
  LocalDictionaryBackend,
  createTranslator,
  resetTranslatorCache,
  translateText,
} from "../src/translator.ts";

afterEach(() => {
  resetTranslatorCache();
  delete (globalThis as { Translator?: unknown }).Translator;
});

describe("LocalDictionaryBackend", () => {
  it("translates a known English word into Japanese", async () => {
    const backend = new LocalDictionaryBackend();
    const result = await backend.translate({ text: "context" });
    expect(result.backend).toBe("local-dictionary");
    expect(result.targetLang).toBe("ja");
    expect(result.text).toContain("文脈");
  });
});

describe("createTranslator", () => {
  it("falls back to the local dictionary when Chrome Translator is missing", async () => {
    const backend = await createTranslator();
    expect(await backend.available()).toBe(true);
    const result = await backend.translate({ text: "strategy" });
    expect(result.text.length).toBeGreaterThan(0);
  });
});

describe("translateText", () => {
  it("uses Chrome Translator when the API succeeds", async () => {
    (globalThis as { Translator: unknown }).Translator = {
      availability: async () => "available",
      create: async () => ({
        translate: async (text: string) => `訳:${text}`,
      }),
    };

    const result = await translateText({ text: "comprehension" });
    expect(result.backend).toBe("chrome-translator");
    expect(result.text).toBe("訳:comprehension");
  });

  it("falls back to the local dictionary when Chrome Translator create fails", async () => {
    (globalThis as { Translator: unknown }).Translator = {
      availability: async () => "downloadable",
      create: async () => {
        throw new Error("NotAllowedError");
      },
    };

    const result = await translateText({ text: "context" });
    expect(result.backend).toBe("local-dictionary");
    expect(result.text).toContain("文脈");
  });
});

describe("ChromeTranslatorBackend", () => {
  it("reports unavailable when the API is missing", async () => {
    const backend = new ChromeTranslatorBackend();
    expect(await backend.available()).toBe(false);
  });
});
