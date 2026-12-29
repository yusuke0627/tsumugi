import { describe, expect, it } from "vitest";
import {
  alignLemma,
  detectLanguage,
  isImportantTerm,
  isStopword,
  normalizeTerm,
  tokenizeEnglish,
} from "../src/index.ts";

describe("normalizeTerm", () => {
  it("lowercases, trims, and strips surrounding punctuation", () => {
    expect(normalizeTerm("  Learning! ")).toBe("learning");
    expect(normalizeTerm("“Context”")).toBe("context");
  });

  it("keeps inner apostrophes and collapses whitespace", () => {
    expect(normalizeTerm("Don't   stop")).toBe("don't stop");
    expect(normalizeTerm("world’s")).toBe("world's");
  });
});

describe("alignLemma", () => {
  it("maps experts and expert onto one lemma", () => {
    expect(alignLemma("experts")).toBe("expert");
    expect(alignLemma("expert")).toBe("expert");
    expect(alignLemma("Experts!")).toBe("expert");
  });

  it("maps curly and straight world's onto one lemma", () => {
    expect(alignLemma("world’s")).toBe("world's");
    expect(alignLemma("world's")).toBe("world's");
  });
});

describe("tokenizeEnglish", () => {
  it("extracts English words from mixed text", () => {
    expect(tokenizeEnglish("Read the article, then pause.")).toEqual([
      "Read",
      "the",
      "article",
      "then",
      "pause",
    ]);
    expect(tokenizeEnglish("the world’s guide")).toEqual(["the", "world’s", "guide"]);
  });
});

describe("importance", () => {
  it("treats short function words as unimportant", () => {
    expect(isStopword("the")).toBe(true);
    expect(isImportantTerm("the")).toBe(false);
    expect(isImportantTerm("context")).toBe(true);
  });
});

describe("detectLanguage", () => {
  it("detects Japanese when kana or kanji is present", () => {
    expect(detectLanguage("文脈")).toBe("ja");
    expect(detectLanguage("context")).toBe("en");
  });
});
