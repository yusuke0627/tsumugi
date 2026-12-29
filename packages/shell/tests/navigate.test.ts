import { describe, expect, it } from "vitest";
import { isAllowedNavigation, resolveAddress } from "../src/navigate.js";

describe("resolveAddress", () => {
  it("keeps http, https, and file URLs", () => {
    expect(resolveAddress("https://en.wikipedia.org/wiki/Reading")).toBe(
      "https://en.wikipedia.org/wiki/Reading",
    );
    expect(resolveAddress("http://127.0.0.1:17321/export")).toBe("http://127.0.0.1:17321/export");
    expect(resolveAddress("file:///tmp/article.html")).toBe("file:///tmp/article.html");
  });

  it("adds https to bare hosts and file URLs to absolute paths", () => {
    expect(resolveAddress("en.wikipedia.org/wiki/Reading")).toBe("https://en.wikipedia.org/wiki/Reading");
    expect(resolveAddress("/tmp/article.html")).toMatch(/^file:\/\/\/tmp\/article\.html$/);
  });

  it("rejects script URLs and empty input", () => {
    expect(resolveAddress("")).toBeUndefined();
    expect(resolveAddress("javascript:alert(1)")).toBeUndefined();
    expect(isAllowedNavigation("chrome://extensions")).toBe(false);
    expect(isAllowedNavigation("https://example.com")).toBe(true);
  });
});
