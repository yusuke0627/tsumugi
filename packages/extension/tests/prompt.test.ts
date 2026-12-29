import { describe, expect, it } from "vitest";
import { acceptGloss } from "../src/prompt.ts";

describe("acceptGloss", () => {
  it("accepts a short gloss", () => {
    expect(acceptGloss("leading", "主要な")).toBe("主要な");
  });

  it("rejects a sentence, the original term, and empty text", () => {
    expect(acceptGloss("leading", "これは主要なガイドです。")).toBeUndefined();
    expect(acceptGloss("leading", "leading")).toBeUndefined();
    expect(acceptGloss("leading", "")).toBeUndefined();
    expect(acceptGloss("leading", "あ".repeat(41))).toBeUndefined();
    expect(acceptGloss("leading", "これは主要なガイドです")).toBeUndefined();
    expect(acceptGloss("leading", "This is a leading guide")).toBeUndefined();
  });
});
