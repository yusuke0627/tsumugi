import { describe, expect, it } from "vitest";
import { isAllowedNavigation, isReadableFrameUrl, resolveAddress } from "../src/navigate.js";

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
    expect(resolveAddress("view-source:https://en.wikipedia.org/wiki/Reading")).toBe(
      "view-source:https://en.wikipedia.org/wiki/Reading",
    );
    expect(resolveAddress("view-source:javascript:alert(1)")).toBeUndefined();
    expect(resolveAddress("view-source:view-source:https://example.com")).toBeUndefined();
    expect(isAllowedNavigation("chrome://extensions")).toBe(false);
    expect(isAllowedNavigation("view-source:https://example.com")).toBe(true);
    expect(isAllowedNavigation("view-source:javascript:alert(1)")).toBe(false);
    expect(isAllowedNavigation("https://example.com")).toBe(true);
  });

  it("reads blob frames from http, https, and file pages", () => {
    expect(isReadableFrameUrl("blob:http://127.0.0.1:8769/article")).toBe(true);
    expect(isReadableFrameUrl("blob:https://example.com/article")).toBe(true);
    expect(isReadableFrameUrl("blob:file:///tmp/article")).toBe(true);
    expect(isReadableFrameUrl("blob:null/article")).toBe(false);
    expect(isReadableFrameUrl("about:blank")).toBe(true);
    expect(isReadableFrameUrl("about:srcdoc")).toBe(true);
    expect(isAllowedNavigation("about:blank")).toBe(false);
    expect(isAllowedNavigation("about:srcdoc")).toBe(false);
    expect(isAllowedNavigation("blob:http://127.0.0.1:8769/article")).toBe(false);
  });
});
