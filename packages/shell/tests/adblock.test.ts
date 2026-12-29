import { describe, expect, it } from "vitest";
import { shouldBlockRequest } from "../src/adblock.js";

describe("shouldBlockRequest", () => {
  it("blocks known ad hosts and ad paths", () => {
    expect(shouldBlockRequest("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js")).toBe(true);
    expect(shouldBlockRequest("https://googleads.g.doubleclick.net/pagead/id")).toBe(true);
    expect(shouldBlockRequest("https://cdn.taboola.com/libtrc/unip/1/tfa.js")).toBe(true);
    expect(shouldBlockRequest("https://news.example/pagead/show_ads.js", "script")).toBe(true);
  });

  it("keeps article pages, local files, and the loopback server", () => {
    expect(shouldBlockRequest("https://en.wikipedia.org/wiki/Reading", "mainFrame")).toBe(false);
    expect(shouldBlockRequest("https://en.wikipedia.org/wiki/Reading")).toBe(false);
    expect(shouldBlockRequest("file:///tmp/article.html", "mainFrame")).toBe(false);
    expect(shouldBlockRequest("http://127.0.0.1:17321/health")).toBe(false);
    expect(shouldBlockRequest("https://news.example/pagead/landing", "mainFrame")).toBe(false);
  });
});
