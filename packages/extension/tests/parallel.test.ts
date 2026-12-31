import { describe, expect, it } from "vitest";
import {
  shouldTranslateBlockText,
  skipParallelReading,
  skipParallelReference,
  skipParallelCategory,
  skipParallelInfobox,
  skipParallelSpoken,
  skipParallelHidden,
  skipParallelTag,
  skipParallelButton,
  skipParallelNote,
} from "../src/parallel.ts";

describe("parallel reading", () => {
  it("keeps ordinary HTML article URLs in scope", () => {
    expect(skipParallelReading("https://en.wikipedia.org/wiki/Reading")).toBe(false);
    expect(skipParallelReading("file:///Users/arakaki/dev/tsumugi/packages/shell/fixtures/article.html")).toBe(
      false,
    );
  });

  it("keeps PDF viewer pages in scope and skips Google Docs", () => {
    expect(
      skipParallelReading(
        "file:///Users/arakaki/dev/tsumugi/packages/shell/dist/pdf.html?src=file%3A%2F%2F%2FUsers%2Farakaki%2Fdev%2Ftsumugi%2Fpackages%2Fshell%2Ffixtures%2Fsample.pdf",
      ),
    ).toBe(false);
    expect(skipParallelReading("https://docs.google.com/document/d/abc/edit")).toBe(true);
  });

  it("translates paragraph-sized text and leaves empty blocks out", () => {
    expect(shouldTranslateBlockText("Comprehension is the ability to understand.")).toBe(true);
    expect(shouldTranslateBlockText(" ")).toBe(false);
    expect(shouldTranslateBlockText("A")).toBe(false);
  });

  it("skips blocks inside a Wikipedia reference list", () => {
    const referenceItem = {
      closest(selector: string) {
        return selector.includes("ol.references") ? {} : null;
      },
    };
    const articleParagraph = {
      closest() {
        return null;
      },
    };
    expect(skipParallelReference(referenceItem)).toBe(true);
    expect(skipParallelReference(articleParagraph)).toBe(false);
  });

  it("skips blocks inside a Wikipedia category list", () => {
    const categoryItem = {
      closest(selector: string) {
        return selector.includes("#catlinks") ? {} : null;
      },
    };
    const articleParagraph = {
      closest() {
        return null;
      },
    };
    expect(skipParallelCategory(categoryItem)).toBe(true);
    expect(skipParallelCategory(articleParagraph)).toBe(false);
  });

  it("skips blocks inside a Wikipedia infobox", () => {
    const infoboxItem = {
      closest(selector: string) {
        return selector.includes(".infobox") ? {} : null;
      },
    };
    const articleParagraph = {
      closest() {
        return null;
      },
    };
    expect(skipParallelInfobox(infoboxItem)).toBe(true);
    expect(skipParallelInfobox(articleParagraph)).toBe(false);
  });

  it("skips blocks inside a Wikipedia spoken-article box", () => {
    const spokenItem = {
      closest(selector: string) {
        return selector.includes(".spoken-wikipedia") ? {} : null;
      },
    };
    const articleParagraph = {
      closest() {
        return null;
      },
    };
    expect(skipParallelSpoken(spokenItem)).toBe(true);
    expect(skipParallelSpoken(articleParagraph)).toBe(false);
  });

  it("skips blocks the reader cannot see", () => {
    const hiddenItem = {
      closest(selector: string) {
        return selector.includes("[hidden]") ? {} : null;
      },
      checkVisibility() {
        return false;
      },
    };
    const collapsedItem = {
      closest() {
        return null;
      },
      checkVisibility() {
        return false;
      },
    };
    const articleParagraph = {
      closest() {
        return null;
      },
      checkVisibility() {
        return true;
      },
    };
    expect(skipParallelHidden(hiddenItem)).toBe(true);
    expect(skipParallelHidden(collapsedItem)).toBe(true);
    expect(skipParallelHidden(articleParagraph)).toBe(false);
  });

  it("skips blocks that are tag links", () => {
    const tagItem = {
      closest() {
        return null;
      },
      querySelector(selector: string) {
        return selector.includes("rel~='tag'") ? {} : null;
      },
    };
    const articleItem = {
      closest() {
        return null;
      },
      querySelector() {
        return null;
      },
    };
    expect(skipParallelTag(tagItem)).toBe(true);
    expect(skipParallelTag(articleItem)).toBe(false);
  });

  it("skips blocks inside a button", () => {
    const buttonItem = {
      closest(selector: string) {
        return selector.includes("button") ? {} : null;
      },
    };
    const articleParagraph = {
      closest() {
        return null;
      },
    };
    expect(skipParallelButton(buttonItem)).toBe(true);
    expect(skipParallelButton(articleParagraph)).toBe(false);
  });

  it("skips blocks inside a note role", () => {
    const noteItem = {
      closest(selector: string) {
        return selector.includes("[role='note']") ? {} : null;
      },
    };
    const articleParagraph = {
      closest() {
        return null;
      },
    };
    expect(skipParallelNote(noteItem)).toBe(true);
    expect(skipParallelNote(articleParagraph)).toBe(false);
  });
});
