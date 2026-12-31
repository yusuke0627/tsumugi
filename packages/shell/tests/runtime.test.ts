import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { unavailableTranslateService } from "../../server/src/gcp-translate.js";
import { startServer, type StartedServer } from "../../server/src/listen.js";
import { handleShellMessage } from "../src/runtime.js";

const servers: StartedServer[] = [];

afterEach(async () => {
  while (servers.length > 0) {
    const started = servers.pop();
    started?.server?.close();
    started?.store?.close();
  }
  delete process.env.TSUMUGI_PORT;
  delete process.env.TSUMUGI_DB_PATH;
  delete process.env.TSUMUGI_HOST;
});

describe("handleShellMessage", () => {
  it("translates English with the local dictionary and saves through the loopback server", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "tsumugi-shell-"));
    process.env.TSUMUGI_HOST = "127.0.0.1";
    process.env.TSUMUGI_PORT = "17329";
    process.env.TSUMUGI_DB_PATH = path.join(dir, "shell.sqlite");
    const started = await startServer(
      {
        host: "127.0.0.1",
        port: 17329,
        dbPath: process.env.TSUMUGI_DB_PATH,
      },
      unavailableTranslateService(),
    );
    servers.push(started);

    const translated = (await handleShellMessage({
      type: "translate",
      payload: { text: "comprehension", sourceLang: "en" },
    })) as { text?: string; backend?: string; failed?: boolean };
    expect(translated.failed).toBeUndefined();
    expect(translated.backend).toBe("local-dictionary");
    expect(translated.text).toBeTruthy();

    await handleShellMessage({
      type: "save-translation",
      payload: {
        url: "file:///tmp/article.html",
        sourceText: "comprehension",
        translatedText: translated.text ?? "",
        sourceLang: "en",
        targetLang: "ja",
        contextBefore: "Reading requires",
        contextAfter: "of the text.",
      },
    });

    const recent = (await handleShellMessage({ type: "recent-translations" })) as {
      translations: Array<{ sourceText: string }>;
    };
    expect(recent.translations[0]?.sourceText).toBe("comprehension");
  });

  it("uses the loopback GCP translator when the local server can reach it", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "tsumugi-shell-gcp-"));
    process.env.TSUMUGI_HOST = "127.0.0.1";
    process.env.TSUMUGI_PORT = "17330";
    process.env.TSUMUGI_DB_PATH = path.join(dir, "shell-gcp.sqlite");
    const started = await startServer(
      {
        host: "127.0.0.1",
        port: 17330,
        dbPath: process.env.TSUMUGI_DB_PATH,
      },
      {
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
      },
    );
    servers.push(started);

    const translated = (await handleShellMessage({
      type: "translate",
      payload: { text: "catastrophic", sourceLang: "en" },
    })) as { text?: string; backend?: string; failed?: boolean };
    expect(translated.failed).toBeUndefined();
    expect(translated.backend).toBe("gcp-translate");
    expect(translated.text).toBe("壊滅的な");
    expect(translated.text).not.toBe("ストロップ");
  });
});
