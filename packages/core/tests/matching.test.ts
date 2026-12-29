import { describe, expect, it } from "vitest";
import { findOccurrences, matchReappearances, selectSubtleHints, surroundingContext, type VocabEntry } from "../src/index.ts";

const lookedUp: VocabEntry = {
  lemma: "context",
  encounterCount: 2,
  lookupCount: 1,
  lastSeenAt: "2026-12-01T00:00:00.000Z",
  lastUrl: "https://example.com/first",
  lastContext: "in this context the word matters",
};

describe("matchReappearances", () => {
  it("finds previously looked-up terms on a different article", () => {
    const hits = matchReappearances(
      "A later article repeats the same context with new details.",
      [lookedUp],
      "https://example.com/second",
    );
    expect(hits).toHaveLength(1);
    expect(hits[0]?.lemma).toBe("context");
    expect(hits[0]?.previousUrl).toBe("https://example.com/first");
  });

  it("does not treat the original article as a reappearance", () => {
    const hits = matchReappearances(
      "A later article repeats the same context with new details.",
      [lookedUp],
      "https://example.com/first",
    );
    expect(hits).toHaveLength(0);
  });
});

describe("selectSubtleHints", () => {
  it("prefers reappearances and keeps the hint list sparse", () => {
    const text =
      "The framework requires a comprehensive evaluation of infrastructure, strategy, and significant resources. Another context appears later.";
    const hints = selectSubtleHints(text, [lookedUp], "https://example.com/second");
    expect(hints.length).toBeLessThanOrEqual(8);
    expect(hints.some((hint) => hint.kind === "reappearance" && hint.lemma === "context")).toBe(true);
    expect(hints.filter((hint) => hint.kind === "unlearned").length).toBeLessThanOrEqual(4);
  });
});

describe("findOccurrences", () => {
  it("matches curly apostrophes against a normalized lemma", () => {
    const hits = findOccurrences("Lifehacker has been the world’s leading guide.", "world's");
    expect(hits).toHaveLength(1);
    expect(hits[0]?.surface).toBe("world’s");
  });
});

describe("aligned reappearance hints", () => {
  it("hints experts after a lookup saved as expert", () => {
    const vocab: VocabEntry[] = [
      {
        lemma: "expert",
        encounterCount: 1,
        lookupCount: 1,
        lastSeenAt: "2026-12-01T00:00:00.000Z",
        lastUrl: "https://example.com/first",
        lastContext: "Our team of experts spend hours researching.",
      },
    ];
    const hits = matchReappearances(
      "Later pages still quote those experts in the same field.",
      vocab,
      "https://example.com/second",
    );
    expect(hits).toHaveLength(1);
    expect(hits[0]?.lemma).toBe("expert");
    expect(hits[0]?.surface).toBe("experts");
  });

  it("hints expert after an older vocab row still stores experts", () => {
    const vocab: VocabEntry[] = [
      {
        lemma: "experts",
        encounterCount: 1,
        lookupCount: 1,
        lastSeenAt: "2026-12-01T00:00:00.000Z",
        lastUrl: "https://example.com/first",
        lastContext: "Our team of experts spend hours researching.",
      },
    ];
    const hints = selectSubtleHints(
      "A later note cites one expert by name.",
      vocab,
      "https://example.com/second",
    );
    expect(hints.some((hint) => hint.kind === "reappearance" && hint.lemma === "expert")).toBe(true);
  });

  it("hints world’s after a lookup saved as world's", () => {
    const vocab: VocabEntry[] = [
      {
        lemma: "world's",
        encounterCount: 1,
        lookupCount: 1,
        lastSeenAt: "2026-12-01T00:00:00.000Z",
        lastUrl: "https://example.com/first",
        lastContext: "the world's leading guide",
      },
    ];
    const hits = matchReappearances(
      "Lifehacker has been the world’s leading guide.",
      vocab,
      "https://example.com/second",
    );
    expect(hits).toHaveLength(1);
    expect(hits[0]?.lemma).toBe("world's");
    expect(hits[0]?.surface).toBe("world’s");
  });
});

describe("surroundingContext", () => {
  it("does not cut example windows through the middle of a word", () => {
    const text = "Our team of experts spend hours researching products.";
    const start = text.indexOf("experts");
    const context = surroundingContext(text, start, start + "experts".length, 12);
    expect(context.before.startsWith("eam")).toBe(false);
    expect(`${context.before} experts ${context.after}`).toContain("team of experts");
    expect(context.after.includes("searching")).toBe(false);
  });
});
