import { afterEach, describe, expect, it } from "vitest";
import {
  ChromeTranslatorBackend,
  LocalDictionaryBackend,
  createTranslator,
  readChromeTranslatorAvailability,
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
    expect(result.text).toBe("理解");
  });

  it("asks Chrome Translator for the detected pair", async () => {
    const seen: Array<{ sourceLanguage: string; targetLanguage: string }> = [];
    (globalThis as { Translator: unknown }).Translator = {
      availability: async (options: { sourceLanguage: string; targetLanguage: string }) => {
        seen.push(options);
        return "available";
      },
      create: async (options: { sourceLanguage: string; targetLanguage: string }) => {
        seen.push(options);
        return {
          translate: async () => "世界",
        };
      },
    };

    const result = await translateText({ text: "这个世界" });
    expect(result.backend).toBe("chrome-translator");
    expect(result.sourceLang).toBe("zh");
    expect(result.targetLang).toBe("ja");
    expect(result.text).toBe("世界");
    expect(seen).toEqual([
      { sourceLanguage: "zh", targetLanguage: "ja" },
      { sourceLanguage: "zh", targetLanguage: "ja" },
    ]);
  });

  it("does not fall back to the original text when a non-dictionary pair cannot translate", async () => {
    await expect(translateText({ text: "这个世界" })).rejects.toThrow(/unavailable/i);
  });

  it("reviews a dictionary fallback translation for a single English word", async () => {
    (globalThis as { Translator: unknown }).Translator = {
      availability: async () => "available",
      create: async () => ({
        translate: async () => "リーディング",
      }),
    };

    const result = await translateText({
      text: "leading",
      contextBefore: "This is a",
      contextAfter: "guide to the topic.",
    });
    expect(result.backend).toBe("chrome-translator");
    expect(result.text).toBe("主要な");
  });

  it("reviews a dictionary-only fallback for leading to", async () => {
    const result = await translateText({
      text: "leading",
      contextBefore: "The policy is",
      contextAfter: "to unrest.",
    });
    expect(result.backend).toBe("local-dictionary");
    expect(result.text).toBe("導く");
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
    expect(await readChromeTranslatorAvailability()).toBe("unavailable");
  });

  it("reports downloadable and downloading so the popover can wait", async () => {
    (globalThis as { Translator: unknown }).Translator = {
      availability: async () => "downloadable",
      create: async () => ({ translate: async (text: string) => text }),
    };
    expect(await readChromeTranslatorAvailability()).toBe("downloadable");

    (globalThis as { Translator: unknown }).Translator = {
      availability: async () => "downloading",
      create: async () => ({ translate: async (text: string) => text }),
    };
    expect(await readChromeTranslatorAvailability()).toBe("downloading");
  });
});
