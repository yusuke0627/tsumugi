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

  it("rebuilds examples from the stored article instead of mid-word lookup windows", () => {
    const pack = exportStudyPack(
      [
        {
          id: "a1",
          url: "https://en.wikipedia.org/wiki/Reading",
          title: "Reading",
          body: "For educators and researchers, reading is a multifaceted cognitive process that involves several interconnected skills, such as word recognition, orthography (spelling), punctuation, alphabetics, phonics, phonemic awareness, vocabulary, comprehension, fluency, and motivation.[6][7]\nOther types of reading exist.",
          visitedAt: "2026-12-26T03:14:11.743Z",
          dwellMs: 1200,
        },
      ],
      [
        {
          id: "t1",
          url: "https://en.wikipedia.org/wiki/Reading",
          sourceText: "comprehension",
          translatedText: "理解",
          sourceLang: "en",
          targetLang: "ja",
          lemma: "comprehension",
          contextBefore: "(spelling), punctuation, alphabetics, phonics, phonemic awareness, vocabulary,",
          contextAfter: ", fluency, and motivation.[6][7]\n\nOther types of reading and writing, such as pi",
          createdAt: "2026-12-26T03:14:11.743Z",
        },
      ],
      "2026-12-27T00:00:00.000Z",
    );

    expect(pack.cards[0]?.context).toContain("vocabulary, comprehension, fluency");
    expect(pack.cards[0]?.context).toContain("For educators and researchers");
    expect(pack.cards[0]?.context).not.toContain("[6]");
    expect(pack.cards[0]?.context).not.toContain("such as pi");
    expect(pack.cards[0]?.examples[0]?.context.startsWith("(spelling)")).toBe(false);
  });

  it("folds curly apostrophes into one lemma and keeps the full mission sentence", () => {
    const pack = exportStudyPack(
      [
        {
          id: "a1",
          url: "https://lifehacker.com/",
          title: "Lifehacker",
          body: "Stephen Johnson\nNovember 24, 2026\nOUR MISSION\nSEE MORE\nLifehacker has been the world’s leading guide to tech and life tips, tricks and hacks since 2005. Our job is to figure out how things work.",
          visitedAt: "2026-12-26T03:09:13.894Z",
          dwellMs: 800,
        },
      ],
      [
        {
          id: "t1",
          url: "https://lifehacker.com/",
          sourceText: "world’s",
          translatedText: "世界の",
          sourceLang: "en",
          targetLang: "ja",
          lemma: "world’s",
          contextBefore: "ephen Johnson November 24, 2026 OUR MISSION SEE MORE Lifehacker has been the",
          contextAfter: "leading guide to tech and life tips, tricks and hacks since 2005. Our job is to",
          createdAt: "2026-12-26T03:09:13.894Z",
        },
      ],
      "2026-12-27T00:00:00.000Z",
    );

    expect(pack.cards).toHaveLength(1);
    expect(pack.cards[0]?.lemma).toBe("world's");
    expect(pack.cards[0]?.context).toContain("Lifehacker has been the world's leading guide");
    expect(pack.cards[0]?.context.startsWith("ephen")).toBe(false);
  });

  it("joins leftover lookup slices without splitting a word or inserting a space before punctuation", () => {
    const pack = exportStudyPack(
      [],
      [
        {
          id: "t1",
          url: "https://lifehacker.com/",
          sourceText: "expert",
          translatedText: "専門",
          sourceLang: "en",
          targetLang: "ja",
          lemma: "expert",
          contextBefore: "Our team of",
          contextAfter: "s spend over 5,000 hours researching.",
          createdAt: "2026-12-26T03:13:04.977Z",
        },
      ],
      "2026-12-27T00:00:00.000Z",
    );

    expect(pack.cards[0]?.context).toContain("Our team of experts spend");
    expect(pack.cards[0]?.context).not.toContain("expert s");
  });

  it("prefers the original looked-up occurrence when the same page also has a shorter whole word", () => {
    const pack = exportStudyPack(
      [
        {
          id: "a1",
          url: "https://lifehacker.com/",
          title: "Lifehacker",
          body: "Our team of experts spend over 5,000 hours per month researching.\nOUR TEAM\nLifehacker's team of expert researchers and writers live to figure out how things work.",
          visitedAt: "2026-12-26T03:13:04.977Z",
          dwellMs: 800,
        },
      ],
      [
        {
          id: "t1",
          url: "https://lifehacker.com/",
          sourceText: "expert",
          translatedText: "専門",
          sourceLang: "en",
          targetLang: "ja",
          lemma: "expert",
          contextBefore: "Our team of",
          contextAfter: "s spend over 5,000 hours per month researching.",
          createdAt: "2026-12-26T03:13:04.977Z",
        },
      ],
      "2026-12-27T00:00:00.000Z",
    );

    expect(pack.cards[0]?.context).toContain("Our team of experts spend");
    expect(pack.cards[0]?.context).not.toContain("expert researchers");
  });
});
