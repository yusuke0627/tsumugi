import { describe, expect, it } from "vitest";
import { locateLookup } from "../src/lookup.ts";

describe("locateLookup", () => {
  it("uses the occurrence whose nearby text matches the hovered phrase", () => {
    const text = "This is a leading guide. Later, unrest is leading to change.";
    const span = locateLookup(text, "leading", "unrest is leading to change.");
    expect(span).toBeDefined();
    expect(text.slice(span!.start, span!.end + 3)).toContain("leading to");
  });
});
