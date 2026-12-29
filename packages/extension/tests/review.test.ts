import { describe, expect, it } from "vitest";
import { defaultGloss, lookupEntry, pickSense } from "../src/dictionary.ts";
import { needsReview, translationsMatch } from "../src/review.ts";
import { reviewTranslation } from "../src/translator.ts";

describe("dictionary senses", () => {
  it("picks 主要な for leading in leading guide", () => {
    const entry = lookupEntry("leading", "en");
    expect(entry).toBeDefined();
    expect(pickSense(entry!, "This is a leading guide to the topic.")).toBe("主要な");
  });

  it("picks a resolution sense for Health Resolutions", () => {
    const entry = lookupEntry("resolutions", "en");
    expect(entry).toBeDefined();
    expect(pickSense(entry!, "Health Resolutions for the new year")).toMatch(/決意|目標/);
  });

  it("returns 専門家 for experts", () => {
    const entry = lookupEntry("experts", "en");
    expect(entry).toBeDefined();
    expect(pickSense(entry!, "The experts agreed.")).toBe("専門家");
  });

  it("returns undefined when two senses match the same context", () => {
    const entry = [
      { gloss: "主要な", hints: ["guide"] },
      { gloss: "導く", hints: ["guide"] },
    ];
    expect(pickSense(entry, "leading guide")).toBeUndefined();
  });

  it("keeps a single-string entry as the default gloss", () => {
    const entry = lookupEntry("context", "en");
    expect(defaultGloss(entry!)).toBe("文脈");
    expect(pickSense(entry!, "in this context")).toBe("文脈");
  });

  it("looks up a Japanese headword", () => {
    const entry = lookupEntry("専門家", "ja");
    expect(entry).toBeDefined();
    expect(pickSense(entry!, "その専門家は同意した")).toMatch(/expert/);
  });

  it("does not treat because as a cause hint", () => {
    const entry = lookupEntry("leading", "en");
    expect(pickSense(entry!, "This is leading because of costs")).toBeUndefined();
  });
});

describe("needsReview", () => {
  it("reviews an English single word", () => {
    expect(needsReview("leading", "リーディング", "en")).toBe(true);
  });

  it("reviews Japanese of 12 characters", () => {
    expect(needsReview("あいうえおかきくけこさし", "abcdefghijkl", "ja")).toBe(true);
  });

  it("does not review Japanese of 13 characters when the translation differs", () => {
    expect(needsReview("あいうえおかきくけこさしす", "something else", "ja")).toBe(false);
  });

  it("does not review a multi-word English selection when translated", () => {
    expect(needsReview("language acquisition", "言語習得", "en")).toBe(false);
  });

  it("reviews when the translation is empty or unchanged", () => {
    expect(needsReview("language acquisition", "language acquisition", "en")).toBe(true);
    expect(needsReview("leading", "", "en")).toBe(true);
  });

  it("reviews katakana-only Japanese for a Latin source", () => {
    expect(needsReview("leading", "リーディング", "en")).toBe(true);
  });
});

describe("translationsMatch", () => {
  it("matches after trim", () => {
    expect(translationsMatch(" 理解 ", "理解")).toBe(true);
  });
});

const translatorLeading = {
  text: "リーディング",
  sourceLang: "en" as const,
  targetLang: "ja" as const,
  backend: "chrome-translator" as const,
};

describe("reviewTranslation", () => {
  it("replaces リーディング with 主要な for leading guide", async () => {
    const result = await reviewTranslation(translatorLeading, {
      text: "leading",
      contextBefore: "This is a",
      contextAfter: "guide to the topic.",
    });
    expect(result.text).toBe("主要な");
  });

  it("replaces 解決策 with a resolution gloss for Health Resolutions", async () => {
    const result = await reviewTranslation(
      { text: "解決策", sourceLang: "en", targetLang: "ja", backend: "chrome-translator" },
      { text: "resolutions", contextBefore: "Health", contextAfter: "for the new year" },
    );
    expect(result.text).toMatch(/決意|目標/);
  });

  it("replaces 専門 with 専門家", async () => {
    const result = await reviewTranslation(
      { text: "専門", sourceLang: "en", targetLang: "ja", backend: "chrome-translator" },
      { text: "experts", contextBefore: "The", contextAfter: "agreed." },
    );
    expect(result.text).toBe("専門家");
  });

  it("keeps the translator text when it matches the dictionary gloss", async () => {
    const initial = {
      text: "理解",
      sourceLang: "en" as const,
      targetLang: "ja" as const,
      backend: "chrome-translator" as const,
    };
    const result = await reviewTranslation(initial, {
      text: "comprehension",
      contextBefore: "Reading",
      contextAfter: "depends on practice.",
    });
    expect(result.text).toBe("理解");
    expect(result.backend).toBe("chrome-translator");
  });

  it("still returns a translation when context is empty", async () => {
    const result = await reviewTranslation(translatorLeading, { text: "leading" });
    expect(result.text.length).toBeGreaterThan(0);
  });

  it("uses Prompt API only when the dictionary cannot decide", async () => {
    let called = 0;
    const result = await reviewTranslation(
      { text: "xyzzy", sourceLang: "en", targetLang: "ja", backend: "chrome-translator" },
      { text: "xyzzy", contextBefore: "The", contextAfter: "word appears here." },
      async () => {
        called += 1;
        return "なぞ";
      },
    );
    expect(called).toBe(1);
    expect(result.text).toBe("なぞ");
  });

  it("does not call Prompt API when the dictionary decides", async () => {
    let called = 0;
    await reviewTranslation(
      { text: "リーディング", sourceLang: "en", targetLang: "ja", backend: "chrome-translator" },
      { text: "leading", contextBefore: "a", contextAfter: "guide" },
      async () => {
        called += 1;
        return "主要な";
      },
    );
    expect(called).toBe(0);
  });

  it("keeps a Japanese translator gloss instead of the inverted dictionary headword", async () => {
    const result = await reviewTranslation(
      { text: "goal", sourceLang: "ja", targetLang: "en", backend: "chrome-translator" },
      { text: "目標", contextBefore: "今年の", contextAfter: "を決めた" },
      async () => undefined,
    );
    expect(result.text).toBe("goal");
  });

  it("does not replace a short translator gloss with a comma-separated dictionary entry", async () => {
    const result = await reviewTranslation(
      { text: "問題", sourceLang: "en", targetLang: "ja", backend: "chrome-translator" },
      { text: "issue", contextBefore: "The main", contextAfter: "is cost." },
      async () => undefined,
    );
    expect(result.text).toBe("問題");
  });

  it("keeps the first translation when Prompt API is missing", async () => {
    const result = await reviewTranslation(
      { text: "xyzzy", sourceLang: "en", targetLang: "ja", backend: "chrome-translator" },
      { text: "xyzzy", contextBefore: "The", contextAfter: "word appears here." },
    );
    expect(result.text).toBe("xyzzy");
  });
});
