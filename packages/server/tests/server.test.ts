import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveConfig } from "../src/config.ts";
import { TsumugiStore } from "../src/db.ts";
import { createTsumugiServer } from "../src/http.ts";
import {
  unavailableTranslateService,
  type TranslateService,
} from "../src/gcp-translate.ts";
import { pingHealth, startServer } from "../src/listen.ts";

const servers: http.Server[] = [];
const stores: TsumugiStore[] = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        }),
    ),
  );
  for (const store of stores.splice(0)) store.close();
});

async function startTestServer(
  translator: TranslateService = unavailableTranslateService(),
): Promise<{ baseUrl: string; store: TsumugiStore }> {
  const store = new TsumugiStore(":memory:");
  stores.push(store);
  const server = createTsumugiServer(store, translator);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("expected TCP address");
  return { baseUrl: `http://127.0.0.1:${address.port}`, store };
}

async function json(baseUrl: string, path: string, init?: RequestInit): Promise<{ status: number; body: any }> {
  const response = await fetch(`${baseUrl}${path}`, init);
  return { status: response.status, body: await response.json() };
}

describe("resolveConfig", () => {
  it("rejects non-loopback hosts", () => {
    expect(() => resolveConfig({ TSUMUGI_HOST: "0.0.0.0" })).toThrow(/loopback/);
  });
});

describe("tsumugi server", () => {
  it("saves articles and translations, then returns reappearance hints", async () => {
    const { baseUrl } = await startTestServer();

    const health = await json(baseUrl, "/health");
    expect(health.status).toBe(200);
    expect(health.body.ok).toBe(true);

    const firstArticle = await json(baseUrl, "/v1/articles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/first",
        title: "First",
        body: "The surrounding context helps a reader stay with the original sentence.",
      }),
    });
    expect(firstArticle.status).toBe(200);

    const translation = await json(baseUrl, "/v1/translations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/first",
        sourceText: "context",
        translatedText: "文脈",
        contextBefore: "The surrounding",
        contextAfter: "helps a reader",
      }),
    });
    expect(translation.status).toBe(200);
    expect(translation.body.translation.lemma).toBe("context");

    await json(baseUrl, "/v1/articles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/second",
        title: "Second",
        body: "Later reading brings the same context back in a new paragraph.",
      }),
    });

    const hints = await json(baseUrl, "/v1/page-hints", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/second",
        text: "Later reading brings the same context back in a new paragraph.",
      }),
    });
    expect(hints.status).toBe(200);
    expect(hints.body.reappearances[0]?.lemma).toBe("context");

    const exported = await json(baseUrl, "/v1/export");
    expect(exported.status).toBe(200);
    expect(exported.body.cards).toHaveLength(1);
    expect(exported.body.cards[0]?.translation).toBe("文脈");
    expect(exported.body.cards[0]?.lemma).toBe("context");
    expect(exported.body.cards[0]?.lookupCount).toBeGreaterThan(0);
    expect(exported.body.cards[0]?.examples[0]?.context).toContain("context");

    const readable = await fetch(`${baseUrl}/export`);
    const html = await readable.text();
    expect(readable.status).toBe(200);
    expect(readable.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(html).toContain("context");
    expect(html).toContain("文脈");
    expect(html).toContain(exported.body.cards[0]?.examples[0]?.context);
    expect(html).toContain(`lookup ${exported.body.cards[0]?.lookupCount} 回`);
    expect(html).not.toContain("覚えた");
    expect(html).not.toContain("保存");
    expect(html).not.toMatch(/<button[\s>]/i);
  });

  it("keeps JSON export unchanged and renders the same pack as HTML", async () => {
    const { baseUrl } = await startTestServer();

    await json(baseUrl, "/v1/articles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/html",
        title: "HTML",
        body: "A careful reader keeps the original sentence in view while checking a word.",
      }),
    });
    await json(baseUrl, "/v1/translations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/html",
        sourceText: "careful",
        translatedText: "注意深い",
        contextBefore: "A",
        contextAfter: "reader keeps the original sentence",
      }),
    });

    const jsonExport = await fetch(`${baseUrl}/v1/export`, {
      headers: { accept: "text/html" },
    });
    expect(jsonExport.status).toBe(200);
    expect(jsonExport.headers.get("content-type")).toBe("application/json; charset=utf-8");
    const pack = (await jsonExport.json()) as {
      cards: Array<{ lemma: string; translation: string; lookupCount: number; examples: Array<{ context: string }> }>;
    };
    expect(pack.cards).toHaveLength(1);
    expect(pack.cards[0]?.lemma).toBe("careful");
    expect(pack.cards[0]?.translation).toBe("注意深い");

    const readable = await fetch(`${baseUrl}/export`);
    const html = await readable.text();
    expect(html).toContain("careful");
    expect(html).toContain("注意深い");
    expect(html).toContain(pack.cards[0]?.examples[0]?.context ?? "");
    expect(html).toContain(`lookup ${pack.cards[0]?.lookupCount} 回`);
  });

  it("escapes HTML in the readable pack and shows an empty state", async () => {
    const { baseUrl } = await startTestServer();

    const empty = await fetch(`${baseUrl}/export`);
    const emptyHtml = await empty.text();
    expect(empty.status).toBe(200);
    expect(emptyHtml).toContain("まだカードがありません。");

    await json(baseUrl, "/v1/articles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/escape",
        title: "Escape",
        body: "Readers sometimes meet <script>alert(1)</script> inside a quoted example.",
      }),
    });
    await json(baseUrl, "/v1/translations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/escape",
        sourceText: "script",
        translatedText: "<b>スクリプト</b>",
        contextBefore: "meet",
        contextAfter: "alert(1)",
      }),
    });

    const readable = await fetch(`${baseUrl}/export`);
    const html = await readable.text();
    expect(html).toContain("&lt;b&gt;スクリプト&lt;/b&gt;");
    expect(html).not.toContain("<b>スクリプト</b>");
    expect(html).not.toContain("<script>alert(1)</script>");
  });

  it("skips saving and hinting non-article pages, and keeps Wikipedia", async () => {
    const { baseUrl, store } = await startTestServer();
    const wikiBody =
      "Reading is a multifaceted cognitive process that involves word recognition, comprehension, fluency, and motivation.";

    const google = await json(baseUrl, "/v1/articles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://www.google.com/search?q=reading",
        title: "reading - Google Search",
        body: "About 900,000 results. Reading is the process of taking in written language. People also ask about fluency.",
      }),
    });
    expect(google.status).toBe(200);
    expect(google.body.skipped).toBe(true);

    const github = await json(baseUrl, "/v1/articles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://github.com/yusuke0627/tsumugi",
        title: "yusuke0627/tsumugi",
        body: "Code Issues Pull requests Actions Projects Wiki. Reading the README explains how the local server starts.",
      }),
    });
    expect(github.body.skipped).toBe(true);

    const dashboard = await json(baseUrl, "/v1/articles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://app.example.com/dashboard",
        title: "Dashboard",
        body: "Overview\nUsers\nBilling\nSettings\nReports\nAlerts\nAPI keys\nUsage\nTeam\nSupport",
      }),
    });
    expect(dashboard.body.skipped).toBe(true);

    const wiki = await json(baseUrl, "/v1/articles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://en.wikipedia.org/wiki/Reading",
        title: "Reading - Wikipedia",
        body: wikiBody,
      }),
    });
    expect(wiki.status).toBe(200);
    expect(wiki.body.article.url).toBe("https://en.wikipedia.org/wiki/Reading");

    const listed = await json(baseUrl, "/v1/articles");
    expect(listed.body.articles).toHaveLength(1);
    expect(listed.body.articles[0]?.url).toBe("https://en.wikipedia.org/wiki/Reading");

    await json(baseUrl, "/v1/translations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://en.wikipedia.org/wiki/Reading",
        sourceText: "comprehension",
        translatedText: "理解",
        contextBefore: "word recognition,",
        contextAfter: ", fluency, and motivation.",
      }),
    });

    const googleHints = await json(baseUrl, "/v1/page-hints", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://www.google.com/search?q=comprehension",
        text: "Search results mention comprehension in several snippets about reading.",
      }),
    });
    expect(googleHints.body.hints).toEqual([]);
    expect(googleHints.body.reappearances).toEqual([]);

    const githubHints = await json(baseUrl, "/v1/page-hints", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://github.com/yusuke0627/tsumugi/issues/7",
        text: "Keep non-article pages out of learning data, including comprehension notes.",
      }),
    });
    expect(githubHints.body.hints).toEqual([]);

    const dashboardHints = await json(baseUrl, "/v1/page-hints", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://app.example.com/dashboard",
        text: "Overview Users Billing Settings Reports Alerts comprehension Usage Team Support",
      }),
    });
    expect(dashboardHints.body.hints).toEqual([]);

    const wikiHints = await json(baseUrl, "/v1/page-hints", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://en.wikipedia.org/wiki/Literacy",
        text: "Later reading still depends on comprehension and practice.",
      }),
    });
    expect(wikiHints.body.reappearances[0]?.lemma).toBe("comprehension");

    store.saveArticle({
      url: "https://www.google.com/search?q=legacy",
      title: "legacy - Google Search",
      body: "UNIQUE_SEARCH_SNIPPET_BODY comprehension appears in this leftover search page text.",
    });
    await json(baseUrl, "/v1/translations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://www.google.com/search?q=legacy",
        sourceText: "comprehension",
        translatedText: "理解",
        contextBefore: "lookup window",
        contextAfter: "from a search page",
      }),
    });

    const exported = await json(baseUrl, "/v1/export");
    const exportedText = JSON.stringify(exported.body);
    expect(exportedText).not.toContain("UNIQUE_SEARCH_SNIPPET_BODY");
    expect(exported.body.cards[0]?.examples.some((example: { context: string }) => example.context.includes("UNIQUE_SEARCH_SNIPPET_BODY"))).toBe(
      false,
    );
    expect(store.listArticles().some((article) => article.url.includes("google.com/search"))).toBe(true);
  });

  it("cleans leftover Wikipedia chrome before saving and leaves older stored bodies unchanged until the next save", async () => {
    const { baseUrl, store } = await startTestServer();
    const dirtyBody = `Jump to content
.mw-parser-output .hatnote{font-style:italic}Reading is the process of taking in the sense of letters or symbols.[edit]
For educators and researchers, reading is a multifaceted cognitive process that involves word recognition, comprehension, fluency, and motivation.`;

    store.saveArticle({
      url: "https://en.wikipedia.org/wiki/Literacy",
      title: "Literacy - Wikipedia",
      body: "Jump to content Literacy is the ability to read and write in a language.",
    });

    const saved = await json(baseUrl, "/v1/articles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://en.wikipedia.org/wiki/Reading",
        title: "Reading - Wikipedia",
        body: dirtyBody,
      }),
    });

    expect(saved.status).toBe(200);
    expect(saved.body.article.body).not.toContain("Jump to content");
    expect(saved.body.article.body).not.toContain("[edit]");
    expect(saved.body.article.body).not.toContain(".mw-parser-output");
    expect(saved.body.article.body).toContain("Reading is the process of taking in the sense of letters or symbols.");

    const listed = await json(baseUrl, "/v1/articles");
    const literacy = listed.body.articles.find((article: { url: string }) => article.url.includes("Literacy"));
    expect(literacy?.body).toContain("Jump to content");
  });

  it("saves experts and expert as one lemma, then hints and exports that lemma", async () => {
    const { baseUrl, store } = await startTestServer();

    await json(baseUrl, "/v1/articles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/first",
        title: "First",
        body: "Our team of experts spend over 5,000 hours researching products for readers.",
      }),
    });

    const first = await json(baseUrl, "/v1/translations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/first",
        sourceText: "experts",
        translatedText: "専門家",
        contextBefore: "Our team of",
        contextAfter: "spend over 5,000 hours researching products for readers.",
      }),
    });
    expect(first.body.translation.lemma).toBe("expert");

    const second = await json(baseUrl, "/v1/translations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/first",
        sourceText: "expert",
        translatedText: "専門",
        contextBefore: "Our team of",
        contextAfter: "spend over 5,000 hours researching products for readers.",
      }),
    });
    expect(second.body.translation.lemma).toBe("expert");
    expect(store.listVocab().filter((entry) => entry.lemma === "expert")).toHaveLength(1);
    expect(store.listVocab().some((entry) => entry.lemma === "experts" && entry.lookupCount > 0)).toBe(false);

    await json(baseUrl, "/v1/articles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/second",
        title: "Second",
        body: "Later reading still quotes those experts when the same claim returns.",
      }),
    });

    const hints = await json(baseUrl, "/v1/page-hints", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/second",
        text: "Later reading still quotes those experts when the same claim returns.",
      }),
    });
    expect(hints.body.reappearances[0]?.lemma).toBe("expert");
    expect(hints.body.reappearances[0]?.surface).toBe("experts");

    const exported = await json(baseUrl, "/v1/export");
    expect(exported.body.cards).toHaveLength(1);
    expect(exported.body.cards[0]?.lemma).toBe("expert");
  });

  it("saves world’s and world's as one lemma, then hints and exports that lemma", async () => {
    const { baseUrl, store } = await startTestServer();

    await json(baseUrl, "/v1/articles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/first",
        title: "First",
        body: "Lifehacker has been the world’s leading guide to tech and life tips since 2005.",
      }),
    });

    const first = await json(baseUrl, "/v1/translations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/first",
        sourceText: "world’s",
        translatedText: "世界の",
        contextBefore: "Lifehacker has been the",
        contextAfter: "leading guide to tech and life tips since 2005.",
      }),
    });
    expect(first.body.translation.lemma).toBe("world's");

    const second = await json(baseUrl, "/v1/translations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/first",
        sourceText: "world's",
        translatedText: "世界の",
        contextBefore: "Lifehacker has been the",
        contextAfter: "leading guide to tech and life tips since 2005.",
      }),
    });
    expect(second.body.translation.lemma).toBe("world's");
    expect(store.listVocab().some((entry) => entry.lemma === "world's")).toBe(true);
    expect(store.listVocab().some((entry) => entry.lemma === "world’s")).toBe(false);

    await json(baseUrl, "/v1/articles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/second",
        title: "Second",
        body: "A later guide still calls itself the world’s leading source for practical tips.",
      }),
    });

    const hints = await json(baseUrl, "/v1/page-hints", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/second",
        text: "A later guide still calls itself the world’s leading source for practical tips.",
      }),
    });
    expect(hints.body.reappearances[0]?.lemma).toBe("world's");

    const exported = await json(baseUrl, "/v1/export");
    expect(exported.body.cards).toHaveLength(1);
    expect(exported.body.cards[0]?.lemma).toBe("world's");
  });

  it("persists added language codes and skips English learning on those pages", async () => {
    const { baseUrl, store } = await startTestServer();

    const article = await json(baseUrl, "/v1/articles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/zh",
        title: "中文",
        body: "阅读理解帮助读者跟上原来的句子，并且继续把文章读完。这个世界仍然需要仔细阅读。",
      }),
    });
    expect(article.status).toBe(200);
    expect(store.listVocab()).toEqual([]);

    const translation = await json(baseUrl, "/v1/translations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/zh",
        sourceText: "世界",
        translatedText: "世界",
        sourceLang: "zh",
        targetLang: "ja",
        contextBefore: "这个",
        contextAfter: "很大",
      }),
    });
    expect(translation.status).toBe(200);
    expect(translation.body.translation.sourceLang).toBe("zh");
    expect(translation.body.translation.targetLang).toBe("ja");
    expect(store.listVocab()).toEqual([]);

    const hints = await json(baseUrl, "/v1/page-hints", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://example.com/zh",
        text: "阅读理解帮助读者跟上原来的句子，并且继续把文章读完。这个世界仍然需要仔细阅读。",
      }),
    });
    expect(hints.body.hints).toEqual([]);
    expect(hints.body.reappearances).toEqual([]);
  });

  it("translates through the injected GCP service and hides credentials", async () => {
    const { baseUrl } = await startTestServer({
      async status() {
        return { available: true, backend: "gcp-translate" };
      },
      async translate(request) {
        return {
          text: request.text === "catastrophic" ? "壊滅的な" : `訳:${request.text}`,
          sourceLang: request.sourceLang,
          targetLang: request.targetLang,
          backend: "gcp-translate",
          model: "general/translation-llm",
        };
      },
    });

    const status = await json(baseUrl, "/v1/translate-status");
    expect(status.status).toBe(200);
    expect(status.body).toEqual({ available: true, backend: "gcp-translate" });

    const translated = await json(baseUrl, "/v1/translate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "catastrophic", sourceLang: "en", targetLang: "ja" }),
    });
    expect(translated.status).toBe(200);
    expect(translated.body.text).toBe("壊滅的な");
    expect(translated.body.backend).toBe("gcp-translate");
    expect(JSON.stringify(translated.body)).not.toMatch(/token|refresh_token|client_secret/i);
  });

  it("returns 503 when GCP translation is unavailable", async () => {
    const { baseUrl } = await startTestServer();
    const status = await json(baseUrl, "/v1/translate-status");
    expect(status.body).toEqual({ available: false, backend: null });

    const translated = await json(baseUrl, "/v1/translate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "catastrophic" }),
    });
    expect(translated.status).toBe(503);
    expect(translated.body.error).toBe("gcp unavailable");
  });

  it("treats an already listening tsumugi server as healthy", async () => {
    const port = await unusedPort();
    const dbPath = path.join(os.tmpdir(), `tsumugi-listen-${port}.sqlite`);
    const first = await startServer(
      { host: "127.0.0.1", port, dbPath },
      unavailableTranslateService(),
    );
    expect(first.alreadyRunning).toBe(false);
    if (first.server) servers.push(first.server);
    if (first.store) stores.push(first.store);

    const second = await startServer(
      { host: "127.0.0.1", port, dbPath },
      unavailableTranslateService(),
    );
    expect(second.alreadyRunning).toBe(true);
    expect(await pingHealth(first.origin)).toBe(true);
  });
});

function unusedPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close((error) => {
        if (error) reject(error);
        else if (!address || typeof address === "string") reject(new Error("expected TCP address"));
        else resolve(address.port);
      });
    });
    server.on("error", reject);
  });
}
