import { describe, expect, it } from "vitest";
import {
  detectLanguage,
  dictionarySupports,
  isLanguageCode,
  resolveSourceLanguage,
  translationPair,
  usesEnglishLearning,
} from "../src/index.ts";

describe("detectLanguage", () => {
  it("detects Japanese from kana, or from Han plus kana", () => {
    expect(detectLanguage("こんにちは")).toBe("ja");
    expect(detectLanguage("日本語の文脈")).toBe("ja");
  });

  it("does not classify Chinese Han as Japanese", () => {
    expect(detectLanguage("文脈")).toBe("zh");
    expect(detectLanguage("这个世界")).toBe("zh");
  });

  it("detects Hangul as Korean", () => {
    expect(detectLanguage("한글")).toBe("ko");
    expect(detectLanguage("한국어")).toBe("ko");
  });

  it("keeps plain Latin as English", () => {
    expect(detectLanguage("context")).toBe("en");
    expect(detectLanguage("comprehension")).toBe("en");
  });

  it("splits cheap Latin markers for French, German, and Spanish", () => {
    expect(detectLanguage("français")).toBe("fr");
    expect(detectLanguage("le monde")).toBe("fr");
    expect(detectLanguage("für")).toBe("de");
    expect(detectLanguage("das Haus")).toBe("de");
    expect(detectLanguage("niño")).toBe("es");
    expect(detectLanguage("los libros")).toBe("es");
  });
});

describe("resolveSourceLanguage", () => {
  it("treats Han-only text as Japanese when nearby text has kana", () => {
    expect(resolveSourceLanguage("文脈", "この では")).toBe("ja");
  });

  it("keeps Han-only text as Chinese when nearby text has no kana", () => {
    expect(resolveSourceLanguage("世界", "这个 很大")).toBe("zh");
  });

  it("uses nearby Latin markers when the selected word looks English", () => {
    expect(resolveSourceLanguage("bonjour", "tout le monde")).toBe("fr");
  });
});

describe("translationPair", () => {
  it("sends non-Japanese sources to Japanese", () => {
    expect(translationPair("comprehension")).toEqual({ sourceLang: "en", targetLang: "ja" });
    expect(translationPair("这个世界")).toEqual({ sourceLang: "zh", targetLang: "ja" });
    expect(translationPair("한글")).toEqual({ sourceLang: "ko", targetLang: "ja" });
    expect(translationPair("français")).toEqual({ sourceLang: "fr", targetLang: "ja" });
  });

  it("still sends Japanese sources to English", () => {
    expect(translationPair("こんにちは")).toEqual({ sourceLang: "ja", targetLang: "en" });
    expect(translationPair("文脈", "この では")).toEqual({ sourceLang: "ja", targetLang: "en" });
  });
});

describe("language helpers", () => {
  it("accepts only the closed language union", () => {
    expect(isLanguageCode("zh")).toBe(true);
    expect(isLanguageCode("pt")).toBe(false);
  });

  it("keeps dictionary fallback on English and Japanese", () => {
    expect(dictionarySupports("en")).toBe(true);
    expect(dictionarySupports("ja")).toBe(true);
    expect(dictionarySupports("zh")).toBe(false);
  });

  it("keeps English learning on English and Japanese pages", () => {
    expect(usesEnglishLearning("Reading depends on comprehension.")).toBe(true);
    expect(usesEnglishLearning("この文章を読む")).toBe(true);
    expect(usesEnglishLearning("这个世界很大")).toBe(false);
  });
});
