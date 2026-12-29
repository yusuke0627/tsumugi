import { describe, expect, it } from "vitest";
import { hitCanvasRun, stripCanvasMarks, wordFromRun } from "../src/canvas-text.js";

const run = {
  text: "Comprehension is the ability",
  x: 24,
  y: 88,
  width: 280,
  height: 20,
};

describe("canvas text", () => {
  it("hits a recorded fillText run", () => {
    expect(hitCanvasRun([run], 40, 80)).toEqual(run);
    expect(hitCanvasRun([run], 10, 80)).toBeUndefined();
  });

  it("prefers the latest redrawn run", () => {
    const redrawn = { ...run, text: "Comprehension is the skill" };
    expect(hitCanvasRun([run, redrawn], 40, 80)).toEqual(redrawn);
  });

  it("returns the word under the pointer", () => {
    const measure = (value: string) => value.length * 10;
    expect(wordFromRun(run.text, run.x, 30, measure)).toBe("Comprehension");
    expect(wordFromRun(run.text, run.x, 24 + "Comprehension ".length * 10 + 5, measure)).toBe("is");
  });

  it("strips bidi marks from a canvas word", () => {
    const marked = "\u202DTest\u202C";
    const measure = (value: string) => value.length * 10;
    expect(stripCanvasMarks(marked)).toBe("Test");
    expect(wordFromRun(marked, 0, 10, measure)).toBe("Test");
  });
});
