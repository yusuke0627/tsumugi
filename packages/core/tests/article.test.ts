import { describe, expect, it } from "vitest";
import {
  extractArticleFromDocument,
  extractArticleFromHtml,
  exportStudyPack,
  htmlToText,
} from "../src/index.ts";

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

const WIKIPEDIA_DIRTY_BODY = `Jump to content
From Wikipedia, the free encyclopedia
.mw-parser-output .hatnote{font-style:italic}.mw-parser-output div.hatnote{padding-left:1.6em;margin-bottom:0.5em}@media print{body.ns-0 .mw-parser-output .hatnote{display:none!important}}For the town in England, see Reading, Berkshire.
Reading is the process of taking in the sense of letters or symbols.[edit]
For educators and researchers, reading is a multifaceted cognitive process that involves word recognition, comprehension, fluency, and motivation.`;

const CLEAN_ARTICLE_BODY =
  "Readers stay immersed when tools stay quiet. Language acquisition depends on repeated exposure to meaningful vocabulary in context.";

const LIST_PAGE_BODY = `How to meal prep on Sunday
Spend two hours cooking once so weekday dinners stay simple.

The cheapest way to fly
Book midweek flights and skip the airport meal markup.`;

describe("saved article text", () => {
  it("drops Wikipedia skip links, edit links, and leftover CSS from a dirty body", () => {
    const article = extractArticleFromDocument({
      url: "https://en.wikipedia.org/wiki/Reading",
      title: "Reading - Wikipedia",
      bodyText: WIKIPEDIA_DIRTY_BODY,
    });

    expect(article.body).not.toContain("Jump to content");
    expect(article.body).not.toContain("[edit]");
    expect(article.body).not.toContain(".mw-parser-output");
    expect(article.body).not.toContain("font-style:italic");
    expect(article.body).toContain("Reading is the process of taking in the sense of letters or symbols.");
    expect(article.body).toContain(
      "For educators and researchers, reading is a multifaceted cognitive process that involves word recognition, comprehension, fluency, and motivation.",
    );
  });

  it("keeps a clean article body intact", () => {
    const article = extractArticleFromDocument({
      url: "https://example.com/essay",
      title: "Sample essay",
      bodyText: CLEAN_ARTICLE_BODY,
    });

    expect(article.body).toBe(CLEAN_ARTICLE_BODY);
  });

  it("keeps list-page headings with the following sentence", () => {
    const article = extractArticleFromDocument({
      url: "https://lifehacker.com/",
      title: "Lifehacker",
      bodyText: LIST_PAGE_BODY,
    });

    expect(article.body).toContain("How to meal prep on Sunday");
    expect(article.body).toContain("Spend two hours cooking once so weekday dinners stay simple.");
    expect(article.body).toContain("The cheapest way to fly");
    expect(article.body).toContain("Book midweek flights and skip the airport meal markup.");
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

  it("uses a list-page heading plus the following sentence as the example", () => {
    const pack = exportStudyPack(
      [
        {
          id: "a1",
          url: "https://lifehacker.com/",
          title: "Lifehacker",
          body: LIST_PAGE_BODY,
          visitedAt: "2026-12-26T03:09:13.894Z",
          dwellMs: 800,
        },
      ],
      [
        {
          id: "t1",
          url: "https://lifehacker.com/",
          sourceText: "weekday",
          translatedText: "平日",
          sourceLang: "en",
          targetLang: "ja",
          lemma: "weekday",
          contextBefore: "cooking once so",
          contextAfter: "dinners stay simple.",
          createdAt: "2026-12-26T03:09:13.894Z",
        },
      ],
      "2026-12-27T00:00:00.000Z",
    );

    expect(pack.cards[0]?.examples[0]?.context).toContain("How to meal prep on Sunday");
    expect(pack.cards[0]?.examples[0]?.context).toContain(
      "Spend two hours cooking once so weekday dinners stay simple.",
    );
    expect(pack.cards[0]?.examples[0]?.context).not.toContain("The cheapest way to fly");
  });

  it("groups experts and expert onto one exported card", () => {
    const pack = exportStudyPack(
      [],
      [
        {
          id: "t1",
          url: "https://lifehacker.com/",
          sourceText: "experts",
          translatedText: "専門家",
          sourceLang: "en",
          targetLang: "ja",
          lemma: "experts",
          contextBefore: "Our team of",
          contextAfter: "spend over 5,000 hours researching.",
          createdAt: "2026-12-26T03:13:04.977Z",
        },
        {
          id: "t2",
          url: "https://lifehacker.com/",
          sourceText: "expert",
          translatedText: "専門",
          sourceLang: "en",
          targetLang: "ja",
          lemma: "expert",
          contextBefore: "team of",
          contextAfter: "researchers and writers",
          createdAt: "2026-12-26T03:14:04.977Z",
        },
      ],
      "2026-12-27T00:00:00.000Z",
      [
        {
          lemma: "experts",
          encounterCount: 2,
          lookupCount: 1,
          lastSeenAt: "2026-12-26T03:13:04.977Z",
          lastUrl: "https://lifehacker.com/",
          lastContext: "Our team of experts spend over 5,000 hours researching.",
        },
      ],
    );

    expect(pack.cards).toHaveLength(1);
    expect(pack.cards[0]?.lemma).toBe("expert");
    expect(pack.cards[0]?.lookupCount).toBe(1);
  });

  it("groups curly and straight world's onto one exported card", () => {
    const pack = exportStudyPack(
      [],
      [
        {
          id: "t1",
          url: "https://lifehacker.com/",
          sourceText: "world’s",
          translatedText: "世界の",
          sourceLang: "en",
          targetLang: "ja",
          lemma: "world’s",
          contextBefore: "Lifehacker has been the",
          contextAfter: "leading guide",
          createdAt: "2026-12-26T03:09:13.894Z",
        },
        {
          id: "t2",
          url: "https://lifehacker.com/",
          sourceText: "world's",
          translatedText: "世界の",
          sourceLang: "en",
          targetLang: "ja",
          lemma: "world's",
          contextBefore: "Lifehacker has been the",
          contextAfter: "leading guide",
          createdAt: "2026-12-26T03:10:13.894Z",
        },
      ],
      "2026-12-27T00:00:00.000Z",
    );

    expect(pack.cards).toHaveLength(1);
    expect(pack.cards[0]?.lemma).toBe("world's");
  });
});
