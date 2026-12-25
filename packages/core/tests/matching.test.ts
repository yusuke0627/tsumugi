import { describe, expect, it } from "vitest";
import { matchReappearances, selectSubtleHints, type VocabEntry } from "../src/index.ts";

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
