import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveConfig } from "../src/config.ts";
import { TsumugiStore } from "../src/db.ts";
import { createTsumugiServer } from "../src/http.ts";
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

async function startTestServer(): Promise<{ baseUrl: string; store: TsumugiStore }> {
  const store = new TsumugiStore(":memory:");
  stores.push(store);
  const server = createTsumugiServer(store);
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
    expect(exported.body.cards).toHaveLength(1);
    expect(exported.body.cards[0]?.translation).toBe("文脈");
  });

  it("treats an already listening tsumugi server as healthy", async () => {
    const port = await unusedPort();
    const dbPath = path.join(os.tmpdir(), `tsumugi-listen-${port}.sqlite`);
    const first = await startServer({ host: "127.0.0.1", port, dbPath });
    expect(first.alreadyRunning).toBe(false);
    if (first.server) servers.push(first.server);
    if (first.store) stores.push(first.store);

    const second = await startServer({ host: "127.0.0.1", port, dbPath });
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
