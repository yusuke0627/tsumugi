import { app, BrowserWindow, WebContentsView, ipcMain, session, type WebFrameMain } from "electron";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pingHealth, resolveConfig, startServer, type StartedServer } from "@tsumugi/server";
import { matchesAltLetter } from "../../extension/src/shortcut.js";
import { shouldBlockRequest } from "./adblock.js";
import { isAllowedNavigation, isReadableFrameUrl, resolveAddress } from "./navigate.js";
import {
  extractPdfArticle,
  isPdfUrl,
  isPdfViewerUrl,
  pdfSourceFromViewerUrl,
  readPdfBytes,
  type PdfArticle,
} from "./pdf.js";
import { handleShellMessage, shellServerOrigin } from "./runtime.js";
import type { RuntimeRequest } from "../../extension/src/protocol.js";

const TOOLBAR_HEIGHT = 52;
const root = path.dirname(fileURLToPath(import.meta.url));
const extensionDist = path.resolve(root, "../../extension/dist");

let win: BrowserWindow | undefined;
let chromeView: WebContentsView | undefined;
let pageView: WebContentsView | undefined;
let started: StartedServer | undefined;
const pdfArticles = new Map<string, PdfArticle>();

async function boot(): Promise<void> {
  started = await startServer(resolveConfig());
  installAdBlock();
  createWindow();
  if (process.env.TSUMUGI_SHELL_VERIFY === "1") {
    await runVerify();
  }
}

function installAdBlock(): void {
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: shouldBlockRequest(details.url, details.resourceType) });
  });
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 720,
    minHeight: 480,
    title: "tsumugi",
    backgroundColor: "#f6f3ec",
    show: true,
  });

  chromeView = new WebContentsView({
    webPreferences: {
      preload: path.join(root, "preload-chrome.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  pageView = new WebContentsView({
    webPreferences: {
      preload: path.join(root, "preload-page.js"),
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: true,
      sandbox: true,
    },
  });

  win.contentView.addChildView(chromeView);
  win.contentView.addChildView(pageView);
  layout();
  win.on("resize", layout);

  const page = pageView.webContents;
  page.setWindowOpenHandler(() => ({ action: "deny" }));
  page.on("will-navigate", (event, url) => {
    if (!isAllowedNavigation(url) && url !== "about:blank") {
      event.preventDefault();
      return;
    }
    if (isPdfUrl(url)) {
      event.preventDefault();
      void openPdf(url);
    }
  });
  page.on("did-navigate", () => {
    void publishState();
  });
  page.on("did-navigate-in-page", () => {
    void publishState();
  });
  page.on("did-finish-load", () => {
    void onPageLoaded();
  });
  page.on("did-frame-finish-load", (_event, isMainFrame) => {
    if (!isMainFrame) void injectReader();
  });
  page.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && matchesAltLetter(input, "t")) {
      event.preventDefault();
      for (const frame of page.mainFrame.framesInSubtree) {
        frame.send("tsumugi-page-message", { type: "translate-selection" });
      }
    }
    if (input.type === "keyDown" && matchesAltLetter(input, "p")) {
      event.preventDefault();
      for (const frame of page.mainFrame.framesInSubtree) {
        frame.send("tsumugi-page-message", { type: "toggle-parallel-reading" });
      }
    }
    if (input.type === "keyDown" && matchesAltLetter(input, "b")) {
      event.preventDefault();
      for (const frame of page.mainFrame.framesInSubtree) {
        frame.send("tsumugi-page-message", { type: "toggle-beside-reading" });
      }
    }
  });

  void chromeView.webContents.loadFile(path.join(root, "chrome.html"));
  void page.loadFile(path.join(root, "start.html"));
}

function layout(): void {
  if (!win || !chromeView || !pageView) return;
  const size = win.getContentSize();
  const width = size[0] ?? 0;
  const height = size[1] ?? 0;
  chromeView.setBounds({ x: 0, y: 0, width, height: TOOLBAR_HEIGHT });
  pageView.setBounds({ x: 0, y: TOOLBAR_HEIGHT, width, height: Math.max(0, height - TOOLBAR_HEIGHT) });
}

async function onPageLoaded(): Promise<void> {
  if (!pageView) return;
  const url = pageView.webContents.getURL();
  if (isPdfViewerUrl(url)) {
    await waitForPdfReady();
    await injectReader();
    await publishState();
    return;
  }
  const contentType = await pageView.webContents.executeJavaScript("document.contentType").catch(() => "");
  if (contentType === "application/pdf" || isPdfUrl(url)) {
    await openPdf(url);
    return;
  }
  await injectReader();
  await publishState();
}

async function openPage(url: string): Promise<void> {
  if (!pageView) return;
  if (isPdfUrl(url)) {
    await openPdf(url);
    return;
  }
  await pageView.webContents.loadURL(url);
}

async function openPdf(url: string): Promise<void> {
  if (!pageView) return;
  const article = await loadPdfArticle(url);
  pdfArticles.set(url, article);
  await pageView.webContents.loadFile(path.join(root, "pdf.html"), { query: { src: url } });
}

async function loadPdfArticle(url: string): Promise<PdfArticle> {
  const cached = pdfArticles.get(url);
  if (cached) return cached;
  const article = await extractPdfArticle(url, await readPdfBytes(url));
  pdfArticles.set(url, article);
  return article;
}

async function waitForPdfReady(): Promise<void> {
  await waitFor(async () => {
    const ready = await pageView?.webContents.executeJavaScript("Boolean(window.__tsumugiPdfReady)");
    return ready === true;
  });
}

function currentPageUrl(): string {
  const url = pageView?.webContents.getURL() ?? "";
  return pdfSourceFromViewerUrl(url) ?? url;
}

async function injectReader(): Promise<void> {
  if (!pageView) return;
  const url = pageView.webContents.getURL();
  if (!isAllowedNavigation(url) && !isPdfViewerUrl(url)) return;
  const css = await readFile(path.join(extensionDist, "content.css"), "utf8");
  const js = await readFile(path.join(extensionDist, "content.js"), "utf8");
  for (const frame of pageView.webContents.mainFrame.framesInSubtree) {
    await injectReaderIntoFrame(frame, css, js);
  }
}

async function injectReaderIntoFrame(
  frame: WebFrameMain,
  css: string,
  js: string,
): Promise<void> {
  if (frame.detached) return;
  if (!isReadableFrameUrl(frame.url) && !isPdfViewerUrl(frame.url)) return;
  try {
    const already = await frame.executeJavaScript("Boolean(window.__tsumugiReader)", true);
    if (already === true) return;
    await frame.executeJavaScript(
      `(() => {
        if (window.tsumugiRuntime) return;
        try {
          if (window.parent && window.parent !== window && window.parent.tsumugiRuntime) {
            window.tsumugiRuntime = window.parent.tsumugiRuntime;
          }
        } catch {}
      })()`,
      true,
    );
    await frame.executeJavaScript(
      `(() => {
        const style = document.createElement("style");
        style.setAttribute("data-tsumugi", "reader");
        style.textContent = ${JSON.stringify(css)};
        document.documentElement.appendChild(style);
      })()`,
      true,
    );
    await frame.executeJavaScript(js, true);
    await frame.executeJavaScript("window.__tsumugiReader = true", true);
  } catch {
    // Cross-origin or unfinished frames can reject injection; skip that frame.
  }
}

async function publishState(): Promise<void> {
  if (!chromeView || !pageView) return;
  const origin = shellServerOrigin();
  chromeView.webContents.send("shell-state", {
    url: currentPageUrl(),
    title: pageView.webContents.getTitle(),
    canGoBack: pageView.webContents.navigationHistory.canGoBack(),
    canGoForward: pageView.webContents.navigationHistory.canGoForward(),
    serverOk: await pingHealth(origin),
  });
}

function bindIpc(): void {
  ipcMain.handle("tsumugi-runtime", async (_event, message: RuntimeRequest) => {
    try {
      const payload = await handleShellMessage(message, currentPageUrl());
      return { ok: true, payload };
    } catch (error) {
      const messageText = error instanceof Error ? error.message : "unknown error";
      return { ok: false, error: messageText };
    }
  });

  ipcMain.handle("shell-navigate", async (_event, input: string) => {
    const url = resolveAddress(String(input ?? ""));
    if (!url || !pageView) return false;
    await openPage(url);
    return true;
  });
  ipcMain.handle("shell-pdf-document", async () => {
    const source = pdfSourceFromViewerUrl(pageView?.webContents.getURL() ?? "");
    if (!source) {
      return { url: "", title: "PDF", text: "" };
    }
    return loadPdfArticle(source);
  });
  ipcMain.handle("shell-back", () => {
    pageView?.webContents.navigationHistory.goBack();
  });
  ipcMain.handle("shell-forward", () => {
    pageView?.webContents.navigationHistory.goForward();
  });
  ipcMain.handle("shell-reload", () => {
    const source = pdfSourceFromViewerUrl(pageView?.webContents.getURL() ?? "");
    if (source) {
      pdfArticles.delete(source);
      void openPdf(source);
      return;
    }
    pageView?.webContents.reload();
  });
  ipcMain.handle("shell-state", async () => {
    const origin = shellServerOrigin();
    return {
      url: currentPageUrl(),
      title: pageView?.webContents.getTitle() ?? "tsumugi",
      canGoBack: pageView?.webContents.navigationHistory.canGoBack() ?? false,
      canGoForward: pageView?.webContents.navigationHistory.canGoForward() ?? false,
      serverOk: await pingHealth(origin),
    };
  });
}

async function runVerify(): Promise<void> {
  const target = process.env.TSUMUGI_SHELL_VERIFY_URL;
  const needle = process.env.TSUMUGI_SHELL_VERIFY_WORD ?? "comprehension";
  if (!pageView || !target) {
    console.error(JSON.stringify({ ok: false, error: "missing verify url" }));
    app.exit(1);
    return;
  }

  try {
    await openPage(target);
    await waitFor(async () => {
      const frames = pageView?.webContents.mainFrame.framesInSubtree ?? [];
      for (const frame of frames) {
        const hasNeedle = await frame
          .executeJavaScript(
            `(() => {
              const needle = ${JSON.stringify(needle)};
              if ((document.body?.innerText ?? "").includes(needle)) return true;
              return (window.__tsumugiCanvasRuns ?? []).some((run) => String(run.text ?? "").includes(needle));
            })()`,
          )
          .catch(() => false);
        if (hasNeedle !== true) continue;
        const ready = await frame
          .executeJavaScript("Boolean(window.tsumugiRuntime && window.__tsumugiReader)")
          .catch(() => false);
        if (ready === true) return true;
      }
      return false;
    }, 15000).catch(() => {
      throw new Error("reader did not become ready");
    });
    let parallel: { originals: string[]; translations: string[] } | undefined;
    if (process.env.TSUMUGI_SHELL_VERIFY_PARALLEL === "1") {
      const beforeCount = await pageView.webContents.executeJavaScript(
        "document.querySelectorAll('.tsumugi-parallel').length",
      );
      if (beforeCount !== 0) {
        throw new Error("parallel translations were already visible");
      }
      pageView.webContents.sendInputEvent({ type: "keyDown", keyCode: "P", modifiers: ["alt"] });
      pageView.webContents.sendInputEvent({ type: "keyUp", keyCode: "P", modifiers: ["alt"] });
      parallel = await waitFor(async () => {
        const snapshot = await pageView?.webContents.executeJavaScript(`({
          originals: [document.body?.innerText ?? ""],
          translations: [...document.querySelectorAll(".tsumugi-parallel")].map((node) => node.textContent ?? ""),
        })`);
        return snapshot?.translations?.length ? snapshot : undefined;
      }, 15000).catch(() => {
        throw new Error("parallel translations did not appear");
      });
      if (!parallel?.originals.some((text) => text.includes(needle))) {
        throw new Error("original paragraph disappeared");
      }
    }
    const framesForSelect = pageView.webContents.mainFrame.framesInSubtree;
    for (const frame of framesForSelect) {
      await frame.executeJavaScript(selectWordScript(needle), true).catch(() => false);
      await frame.executeJavaScript(clickCanvasWordScript(needle), true).catch(() => false);
    }
    const popover = await waitFor(async () => {
      const frames = pageView?.webContents.mainFrame.framesInSubtree ?? [];
      for (const frame of frames) {
        const text = await frame
          .executeJavaScript("document.getElementById('tsumugi-popover')?.innerText ?? ''")
          .catch(() => "");
        if (typeof text === "string" && text.trim()) return text;
      }
      return undefined;
    }, 20000).catch(() => {
      throw new Error("selection popover did not appear");
    });
    let saveButtons = 0;
    for (const frame of pageView.webContents.mainFrame.framesInSubtree) {
      const count = await frame
        .executeJavaScript(
          "[...document.querySelectorAll('button, a')].filter((node) => /保存|覚えた/.test(node.textContent ?? '')).length",
        )
        .catch(() => 0);
      saveButtons += typeof count === "number" ? count : 0;
    }
    let adProbe: string | undefined;
    if (process.env.TSUMUGI_SHELL_VERIFY_ADBLOCK === "1") {
      adProbe = await waitFor(async () => {
        const value = await pageView?.webContents.executeJavaScript("window.__tsumugiAdProbe ?? ''");
        return value === "blocked" || value === "loaded" ? value : undefined;
      });
      if (adProbe !== "blocked") {
        throw new Error(`ad request was ${adProbe}`);
      }
      const articleProbe = await waitFor(async () => {
        const value = await pageView?.webContents.executeJavaScript("window.__tsumugiArticleProbe ?? ''");
        return value === "loaded" || value === "failed" ? value : undefined;
      });
      if (articleProbe !== "loaded") {
        throw new Error(`article request was ${articleProbe}`);
      }
    }
    console.log(
      JSON.stringify({
        ok: true,
        url: currentPageUrl(),
        popover,
        saveButtons,
        ...(parallel
          ? {
              parallel: {
                translationCount: parallel.translations.length,
                sample: parallel.translations[0] ?? "",
              },
            }
          : {}),
        ...(adProbe ? { adProbe } : {}),
      }),
    );
    app.exit(0);
  } catch (error) {
    const messageText = error instanceof Error ? error.message : "verify failed";
    console.error(JSON.stringify({ ok: false, error: messageText, url: currentPageUrl() }));
    app.exit(1);
  }
}

function clickCanvasWordScript(word: string): string {
  return `(() => {
    const needle = ${JSON.stringify(word)};
    const runs = window.__tsumugiCanvasRuns ?? [];
    const run = runs.find((item) => String(item.text ?? "").includes(needle));
    const canvas = run?.canvas;
    if (!run || !(canvas instanceof HTMLCanvasElement)) return false;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext("2d");
    if (!ctx || rect.width === 0 || rect.height === 0) return false;
    const prefix = run.text.slice(0, run.text.indexOf(needle));
    const start = run.x + ctx.measureText(prefix).width;
    const width = ctx.measureText(needle).width;
    const clientX = rect.left + ((start + width / 2) / canvas.width) * rect.width;
    const clientY = rect.top + ((run.y - run.height / 2) / canvas.height) * rect.height;
    const top = document.elementFromPoint(clientX, clientY) ?? canvas;
    top.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, clientX, clientY }));
    return true;
  })()`;
}

function selectWordScript(word: string): string {
  return `(() => {
    const needle = ${JSON.stringify(word)};
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const value = node.nodeValue ?? "";
      const index = value.indexOf(needle);
      if (index < 0) continue;
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + needle.length);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      return true;
    }
    return false;
  })()`;
}

async function waitFor<T>(probe: () => Promise<T | undefined | false>, timeoutMs = 8000): Promise<T> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const value = await probe();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("timed out");
}

app.whenReady().then(() => {
  bindIpc();
  return boot();
});

app.on("window-all-closed", () => {
  if (started && !started.alreadyRunning) {
    started.server?.close();
    started.store?.close();
  }
  app.quit();
});
