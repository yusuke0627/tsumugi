import { describe, expect, it } from "vitest";
import { shouldTranslateBlockText, skipParallelReading } from "../src/parallel.ts";

describe("parallel reading", () => {
  it("keeps ordinary HTML article URLs in scope", () => {
    expect(skipParallelReading("https://en.wikipedia.org/wiki/Reading")).toBe(false);
    expect(skipParallelReading("file:///Users/arakaki/dev/tsumugi/packages/shell/fixtures/article.html")).toBe(
      false,
    );
  });

  it("skips PDF viewer pages and Google Docs", () => {
    expect(skipParallelReading("file:///Users/arakaki/dev/tsumugi/packages/shell/dist/pdf.html")).toBe(true);
    expect(skipParallelReading("https://docs.google.com/document/d/abc/edit")).toBe(true);
  });

  it("translates paragraph-sized text and leaves empty blocks out", () => {
    expect(shouldTranslateBlockText("Comprehension is the ability to understand.")).toBe(true);
    expect(shouldTranslateBlockText(" ")).toBe(false);
    expect(shouldTranslateBlockText("A")).toBe(false);
  });
});
