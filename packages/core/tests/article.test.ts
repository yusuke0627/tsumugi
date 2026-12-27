import { describe, expect, it } from "vitest";
import { extractArticleFromHtml, exportStudyPack, htmlToText } from "../src/index.ts";

describe("htmlToText", () => {
  it("strips scripts and tags", () => {
    expect(htmlToText("<p>Hello <em>world</em></p><script>alert(1)</script>")).toBe("Hello world");
  });
});

describe("extractArticleFromHtml", () => {
  it("prefers the article element", () => {
    const html = `
      <html>
        <head><title>Sample essay</title></head>
        <body>
          <nav>Home About</nav>
          <article><h1>Sample essay</h1><p>Readers stay immersed when tools stay quiet.</p></article>
        </body>
      </html>
    `;
    const article = extractArticleFromHtml(html, "https://example.com/essay");
    expect(article.title).toBe("Sample essay");
    expect(article.body).toContain("Readers stay immersed");
    expect(article.body).not.toContain("Home About");
  });

  it("drops navigation, sidebar, and footer chrome", () => {
    const html = `
      <html>
        <head><title>Long read</title></head>
        <body>
          <nav>Home About Login Subscribe</nav>
          <aside class="sidebar">Related links and popular tags</aside>
          <div id="mw-content-text">
            <p>Language acquisition depends on repeated exposure to meaningful vocabulary in context.</p>
            <p>Readers stay with a passage when the surrounding explanation remains quiet and readable.</p>
          </div>
          <footer>Privacy Terms Contact</footer>
        </body>
      </html>
    `;
    const article = extractArticleFromHtml(html, "https://example.com/long-read");
    expect(article.body).toContain("Language acquisition depends");
    expect(article.body).not.toContain("Home About Login");
    expect(article.body).not.toContain("Related links");
    expect(article.body).not.toContain("Privacy Terms");
  });
});

describe("exportStudyPack", () => {
  it("builds cards from translation logs without extra user input", () => {
    const pack = exportStudyPack(
      [
        {
          id: "a1",
          url: "https://example.com/essay",
          title: "Sample essay",
          body: "Readers stay immersed.",
          visitedAt: "2026-12-01T00:00:00.000Z",
          dwellMs: 1200,
        },
      ],
      [
        {
          id: "t1",
          url: "https://example.com/essay",
          sourceText: "immersed",
          translatedText: "没頭した",
          sourceLang: "en",
          targetLang: "ja",
          lemma: "immersed",
          contextBefore: "Readers stay",
          contextAfter: "when tools stay quiet.",
          createdAt: "2026-12-01T00:01:00.000Z",
        },
      ],
      "2026-12-01T00:02:00.000Z",
    );

    expect(pack.articleCount).toBe(1);
    expect(pack.cards[0]?.lemma).toBe("immersed");
    expect(pack.cards[0]?.context).toContain("Readers stay immersed");
    expect(pack.cards[0]?.lookupCount).toBe(1);
    expect(pack.cards[0]?.examples).toHaveLength(1);
  });

  it("collapses repeated lookups into one card with first context and counts", () => {
    const pack = exportStudyPack(
      [
        {
          id: "a1",
          url: "https://example.com/first",
          title: "First",
          body: "The surrounding context helps a reader.",
          visitedAt: "2026-12-01T00:00:00.000Z",
          dwellMs: 800,
        },
        {
          id: "a2",
          url: "https://example.com/second",
          title: "Second",
          body: "A later article repeats the same context.",
          visitedAt: "2026-12-02T00:00:00.000Z",
          dwellMs: 900,
        },
      ],
      [
        {
          id: "t2",
          url: "https://example.com/second",
          sourceText: "context",
          translatedText: "文脈",
          sourceLang: "en",
          targetLang: "ja",
          lemma: "context",
          contextBefore: "repeats the same",
          contextAfter: "in a new paragraph.",
          createdAt: "2026-12-02T00:01:00.000Z",
        },
        {
          id: "t1",
          url: "https://example.com/first",
          sourceText: "context",
          translatedText: "文脈",
          sourceLang: "en",
          targetLang: "ja",
          lemma: "context",
          contextBefore: "The surrounding",
          contextAfter: "helps a reader.",
          createdAt: "2026-12-01T00:01:00.000Z",
        },
      ],
      "2026-12-02T00:02:00.000Z",
      [
        {
          lemma: "context",
          encounterCount: 4,
          lookupCount: 2,
          lastSeenAt: "2026-12-02T00:01:00.000Z",
          lastUrl: "https://example.com/second",
          lastContext: "repeats the same context in a new paragraph.",
        },
      ],
    );

    expect(pack.cards).toHaveLength(1);
    expect(pack.lookupCount).toBe(2);
    expect(pack.cards[0]?.lookupCount).toBe(2);
    expect(pack.cards[0]?.encounterCount).toBe(4);
    expect(pack.cards[0]?.url).toBe("https://example.com/first");
    expect(pack.cards[0]?.context).toContain("The surrounding context helps a reader.");
    expect(pack.cards[0]?.examples).toHaveLength(2);
  });
});
