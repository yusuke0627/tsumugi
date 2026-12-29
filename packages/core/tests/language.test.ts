import { describe, expect, it } from "vitest";
import {
  detectLanguage,
  dictionarySupports,
  isLanguageCode,
  pageLanguageOf,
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

  it("keeps English articles English when a few foreign words appear", () => {
    const article =
      "Reading is a process that involves several skills, and readers use them to understand the text. " +
      "Some words come from French, such as café and résumé, while others come from German, like über. " +
      "The word for reading in Chinese is 阅读, and in Korean it is 읽기. Los Angeles is a city in the United States.";
    expect(detectLanguage(article)).toBe("en");
    expect(usesEnglishLearning(article)).toBe(true);
  });

  it("recognizes whole French, German, and Spanish paragraphs", () => {
    expect(detectLanguage("La lecture est une activité qui permet de comprendre un texte écrit.")).toBe("fr");
    expect(detectLanguage("Lesen ist eine Tätigkeit, bei der man einen geschriebenen Text versteht.")).toBe("de");
    expect(detectLanguage("La lectura es una actividad que permite comprender un texto escrito.")).toBe("es");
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

  it("keeps loanwords and ambiguous words English inside an English sentence", () => {
    expect(resolveSourceLanguage("café", "She walked into the and ordered a coffee")).toBe("en");
    expect(resolveSourceLanguage("pour", "You should the water into the glass")).toBe("en");
    expect(resolveSourceLanguage("die", "", "en")).toBe("en");
  });

  it("falls back to the page language when the selection has no markers", () => {
    expect(resolveSourceLanguage("lecture", "", "fr")).toBe("fr");
    expect(resolveSourceLanguage("文脈", "", "ja")).toBe("ja");
    expect(resolveSourceLanguage("comprehension", "この を読む", "ja")).toBe("en");
  });
});

describe("pageLanguageOf", () => {
  it("uses the declared page language only when the text is undecided", () => {
    expect(pageLanguageOf("Lecture rapide", "fr-FR")).toBe("fr");
    expect(pageLanguageOf("This is an article about reading and the way people learn.", "fr")).toBe("en");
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
