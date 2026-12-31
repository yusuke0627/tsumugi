import { describe, expect, it } from "vitest";
import { matchesAltLetter } from "../src/shortcut.ts";

describe("matchesAltLetter", () => {
  it("accepts Alt+P when the key is p", () => {
    expect(matchesAltLetter({ alt: true, key: "p", code: "KeyP" }, "p")).toBe(true);
    expect(matchesAltLetter({ altKey: true, key: "P", code: "KeyP" }, "p")).toBe(true);
  });

  it("accepts Mac Option+P when the key is π", () => {
    expect(matchesAltLetter({ alt: true, key: "π", code: "KeyP" }, "p")).toBe(true);
    expect(matchesAltLetter({ altKey: true, key: "π", code: "KeyP" }, "p")).toBe(true);
  });

  it("accepts Mac Option+T when the key is not t", () => {
    expect(matchesAltLetter({ alt: true, key: "†", code: "KeyT" }, "t")).toBe(true);
  });

  it("accepts Mac Option+B when the key is not b", () => {
    expect(matchesAltLetter({ alt: true, key: "∫", code: "KeyB" }, "b")).toBe(true);
  });

  it("rejects the same keys without Alt", () => {
    expect(matchesAltLetter({ alt: false, key: "p", code: "KeyP" }, "p")).toBe(false);
    expect(matchesAltLetter({ key: "π", code: "KeyP" }, "p")).toBe(false);
  });

  it("rejects a different letter", () => {
    expect(matchesAltLetter({ alt: true, key: "†", code: "KeyT" }, "p")).toBe(false);
  });
});
