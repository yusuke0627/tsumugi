import { describe, expect, it } from "vitest";
import { locateLookup } from "../src/lookup.ts";

describe("locateLookup", () => {
  it("uses the occurrence whose nearby text matches the hovered phrase", () => {
    const text = "This is a leading guide. Later, unrest is leading to change.";
    const span = locateLookup(text, "leading", "unrest is leading to change.");
    expect(span).toBeDefined();
    expect(text.slice(span!.start, span!.end + 3)).toContain("leading to");
  });

  it("finds the selected occurrence of a repeated CJK word", () => {
    const first = "最初の段落では文脈について説明しています。ここは前置きです。";
    const second = "次の段落では別の文脈を扱います。";
    const text = `${first}\n\n${second}`;
    expect(locateLookup(text, "文脈", second)?.start).toBe(text.lastIndexOf("文脈"));
  });
});
