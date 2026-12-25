import { describe, expect, it } from "vitest";
import { LocalDictionaryBackend, createTranslator } from "../src/translator.ts";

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
