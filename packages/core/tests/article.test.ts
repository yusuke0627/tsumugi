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
  });
});
