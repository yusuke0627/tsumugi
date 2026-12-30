import { describe, expect, it } from "vitest";
import { pickReadableRegion } from "../src/readable-root.ts";

describe("pickReadableRegion", () => {
  it("keeps the article region when the full page is longer", () => {
    const article = "Reading is the process of taking in the sense of letters or symbols.";
    const page = `${article}\n\nBefore 2026 ends, please read:\n\nKnowledge should be free wherever you live.`;
    const chosen = pickReadableRegion([{ text: article }], (item) => item.text, { text: page });
    expect(chosen.text).toBe(article);
    expect(chosen.text).not.toContain("Before 2026 ends");
  });

  it("uses the full page when no article region exists", () => {
    const page = "This outer page only holds a frame.";
    const chosen = pickReadableRegion([], (item: { text: string }) => item.text, { text: page });
    expect(chosen.text).toBe(page);
  });
});
