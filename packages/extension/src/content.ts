import {
  CHROME_SELECTOR,
  READABLE_SELECTORS,
  alignLemma,
  extractArticleFromDocument,
  isArticlePage,
  pageLanguageOf,
  resolveSourceLanguage,
  surroundingContext,
} from "@tsumugi/core";
import { pickReadableRegion } from "./readable-root.js";
import { matchesAltLetter } from "./shortcut.js";
import { locateLookup } from "./lookup.js";
import type { LanguageCode, SubtleHint } from "@tsumugi/core";
import {
  needsModelWait,
  popoverLines,
  popoverViewForResult,
  type PopoverView,
} from "./popover.js";
import {
  PARALLEL_BESIDE_HOST_CLASS,
  PARALLEL_BESIDE_ORIGINAL_CLASS,
  PARALLEL_BLOCK_SELECTOR,
  PARALLEL_CLASS,
  shouldTranslateBlockText,
  skipParallelReading,
  skipParallelReference,
  skipParallelCategory,
  skipParallelInfobox,
  skipParallelSpoken,
  skipParallelHidden,
  skipParallelTag,
  skipParallelButton,
  skipParallelNote,
  type ParallelMode,
} from "./parallel.js";
import type { RuntimeRequest, TranslateResponse, TranslatorStatusResponse } from "./protocol.js";

const HINT_CLASS = "tsumugi-hint";
const REAPPEAR_CLASS = "tsumugi-reappear";
const POPOVER_ID = "tsumugi-popover";

const startedAt = Date.now();
let pageText = "";
let pageLanguage: LanguageCode | undefined;
let readableRoot: HTMLElement | null = null;
let lookupSeq = 0;
let parallelMode: ParallelMode = "off";
let parallelSeq = 0;
let lastParallelToggleAt = 0;

void boot();

async function boot(): Promise<void> {
  if (!document.body) return;
  readableRoot = pickReadableRoot();
  pageText = collectReadableText(readableRoot);
  pageLanguage = pageLanguageOf(pageText, document.documentElement.lang);
  bindInteractions();
  mountTouchControls();
  await persistArticle();
  await applyHints();
  window.addEventListener("pagehide", () => {
    void persistArticle();
  });
}

function pickReadableRoot(): HTMLElement {
  const candidates: HTMLElement[] = [];
  for (const selector of READABLE_SELECTORS) {
    document.querySelectorAll(selector).forEach((node) => {
      if (node instanceof HTMLElement) candidates.push(node);
    });
  }
  return pickReadableRegion(candidates, collectReadableText, document.body);
}

function collectReadableText(root: HTMLElement = readableRoot ?? document.body): string {
  const clone = root.cloneNode(true);
  if (!(clone instanceof HTMLElement)) {
    return (root.innerText ?? "").trim();
  }
  clone.querySelectorAll(CHROME_SELECTOR).forEach((node) => node.remove());
  return (clone.innerText || clone.textContent || "").trim();
}

async function persistArticle(): Promise<void> {
  const article = extractArticleFromDocument({
    url: location.href,
    title: document.title,
    bodyText: pageText || collectReadableText(),
  });
  if (article.body.length < 80) return;
  if (!isArticlePage({ url: article.url, title: article.title, body: article.body })) return;
  await send({
    type: "save-article",
    payload: {
      url: article.url,
      title: article.title,
      body: article.body.slice(0, 80_000),
      dwellMs: Date.now() - startedAt,
    },
  });
}

async function applyHints(): Promise<void> {
  const text = pageText || collectReadableText();
  if (!text) return;
  if (!isArticlePage({ url: location.href, title: document.title, body: text })) return;
  const result = await send<{ hints: SubtleHint[] }>({
    type: "page-hints",
    payload: { url: location.href, text },
  });
  if (!result?.hints?.length) return;
  paintHints(result.hints);
}

function paintHints(hints: SubtleHint[]): void {
  const unique = new Map<string, SubtleHint>();
  for (const hint of hints) unique.set(alignLemma(hint.lemma), hint);

  const walker = document.createTreeWalker(readableRoot ?? document.body, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!node.nodeValue || !node.parentElement) continue;
    if (node.parentElement.closest(`#${POPOVER_ID}, .${PARALLEL_CLASS}, script, style, textarea, input, ${CHROME_SELECTOR}`)) continue;
    if (node.parentElement.closest(`.${HINT_CLASS}`)) continue;
    nodes.push(node);
  }

  for (const node of nodes) {
    wrapHintsInTextNode(node, unique);
  }
}

function wrapHintsInTextNode(node: Text, hints: Map<string, SubtleHint>): void {
  const value = node.nodeValue ?? "";
  const matches: Array<{ start: number; end: number; hint: SubtleHint }> = [];
  const wordRe = /\b[A-Za-z]+(?:['’][A-Za-z]+)?\b/g;
  for (const match of value.matchAll(wordRe)) {
    if (match.index === undefined) continue;
    const hint = hints.get(alignLemma(match[0]));
    if (!hint) continue;
    matches.push({ start: match.index, end: match.index + match[0].length, hint });
  }
  if (matches.length === 0) return;
  matches.sort((a, b) => a.start - b.start);

  const frag = document.createDocumentFragment();
  let cursor = 0;
  for (const match of matches) {
    if (match.start < cursor) continue;
    if (match.start > cursor) frag.append(value.slice(cursor, match.start));
    const span = document.createElement("span");
    span.className = match.hint.kind === "reappearance" ? `${HINT_CLASS} ${REAPPEAR_CLASS}` : HINT_CLASS;
    span.dataset.tsumugiLemma = match.hint.lemma;
    span.textContent = value.slice(match.start, match.end);
    frag.append(span);
    cursor = match.end;
  }
  if (cursor < value.length) frag.append(value.slice(cursor));
  node.parentNode?.replaceChild(frag, node);
}

function bindInteractions(): void {
  const translateCurrentSelection = () => {
    window.setTimeout(() => {
      const selected = window.getSelection()?.toString().trim() ?? "";
      if (selected.length >= 2 && selected.length <= 80) {
        void translateAndShow(selected);
      }
    }, 10);
  };

  document.addEventListener("mouseup", translateCurrentSelection);
  document.addEventListener("touchend", translateCurrentSelection);

  document.addEventListener("mouseover", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const hint = target.closest(`.${HINT_CLASS}`);
    if (!(hint instanceof HTMLElement)) return;
    window.setTimeout(() => {
      if (!hint.matches(":hover")) return;
      void translateAndShow(hint.textContent ?? "", hint);
    }, 550);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hidePopover();
    if (matchesAltLetter(event, "p")) {
      event.preventDefault();
      void toggleParallelReading("below");
    }
    if (matchesAltLetter(event, "b")) {
      event.preventDefault();
      void toggleParallelReading("beside");
    }
  });

  document.addEventListener("mousedown", (event) => {
    const popover = document.getElementById(POPOVER_ID);
    if (popover && event.target instanceof Node && !popover.contains(event.target)) {
      hidePopover();
    }
  });

  extensionRuntime().onMessage.addListener((message: { type?: string }) => {
    if (message.type === "translate-selection") {
      const selected = window.getSelection()?.toString().trim() ?? "";
      if (selected) void translateAndShow(selected);
    }
    if (message.type === "toggle-parallel-reading") {
      void toggleParallelReading("below");
    }
    if (message.type === "toggle-beside-reading") {
      void toggleParallelReading("beside");
    }
  });
}

async function translateAndShow(sourceText: string, anchor?: HTMLElement): Promise<void> {
  const text = sourceText.trim();
  if (!text) return;
  const seq = ++lookupSeq;
  const nearby = nearbyText(anchor);
  const span = locateLookup(pageText, text, nearby);
  const context = span
    ? surroundingContext(pageText, span.start, span.end)
    : { before: "", after: "" };
  const languageContext = span
    ? `${context.before} ${context.after}`
    : nearby.slice(0, 400);
  const sourceLang = resolveSourceLanguage(text, languageContext, pageLanguage);
  const payload = { text, sourceLang, contextBefore: context.before, contextAfter: context.after };

  const status = await send<TranslatorStatusResponse>({
    type: "translator-status",
    payload,
  });
  if (seq !== lookupSeq) return;
  if (needsModelWait(status?.availability)) {
    showPopover({ kind: "waiting" }, anchor);
  }

  const translated = await send<TranslateResponse>({
    type: "translate",
    payload,
  });
  if (seq !== lookupSeq) return;
  if (!translated || translated.failed) {
    showPopover({ kind: "failed" }, anchor);
    return;
  }

  showPopover(popoverViewForResult(translated), anchor);
  await send({
    type: "save-translation",
    payload: {
      url: location.href,
      sourceText: text,
      translatedText: translated.text,
      sourceLang: translated.sourceLang,
      targetLang: translated.targetLang,
      contextBefore: context.before,
      contextAfter: context.after,
    },
  });
}

function showPopover(view: PopoverView, anchor?: HTMLElement): void {
  hidePopover();
  const popover = document.createElement("div");
  popover.id = POPOVER_ID;
  const lines = popoverLines(view);
  popover.textContent = lines.text;
  if (lines.note) {
    const note = document.createElement("span");
    note.className = "tsumugi-popover-note";
    note.textContent = lines.note;
    popover.append(note);
  }
  document.body.append(popover);

  const rect = anchor?.getBoundingClientRect() ?? selectionRect();
  const top = window.scrollY + rect.bottom + 8;
  const left = Math.min(window.scrollX + rect.left, window.scrollX + window.innerWidth - 280);
  popover.style.top = `${top}px`;
  popover.style.left = `${Math.max(8, left)}px`;
}

function selectionRect(): DOMRect {
  const selection = window.getSelection();
  if (selection && selection.rangeCount > 0) {
    return selection.getRangeAt(0).getBoundingClientRect();
  }
  return new DOMRect(24, 24, 0, 0);
}

function hidePopover(): void {
  document.getElementById(POPOVER_ID)?.remove();
}

function extensionRuntime(): {
  sendMessage(message: RuntimeRequest): Promise<unknown>;
  onMessage: { addListener(listener: (message: { type?: string }) => void): void };
} {
  const shell = (
    globalThis as {
      tsumugiRuntime?: {
        sendMessage(message: RuntimeRequest): Promise<unknown>;
        onMessage: { addListener(listener: (message: { type?: string }) => void): void };
      };
    }
  ).tsumugiRuntime;
  return shell ?? chrome.runtime;
}

async function send<T>(message: RuntimeRequest): Promise<T | undefined> {
  try {
    const response = (await extensionRuntime().sendMessage(message)) as
      | { ok: true; payload: T }
      | { ok: false; error: string };
    if (!response?.ok) return undefined;
    return response.payload;
  } catch {
    return undefined;
  }
}

async function toggleParallelReading(layout: "below" | "beside"): Promise<void> {
  const now = Date.now();
  if (now - lastParallelToggleAt < 250) return;
  lastParallelToggleAt = now;
  if (skipParallelReading(location.href)) return;
  if (parallelMode === layout) {
    hideParallelReading();
    return;
  }
  hideParallelReading();
  await showParallelReading(layout);
}

async function showParallelReading(layout: "below" | "beside"): Promise<void> {
  const seq = ++parallelSeq;
  parallelMode = layout;
  const blocks = collectParallelBlocks();
  for (const block of blocks) {
    if (seq !== parallelSeq || parallelMode !== layout) return;
    const text = blockSourceText(block);
    if (!shouldTranslateBlockText(text)) continue;
    const translated = await translateBlock(text);
    if (seq !== parallelSeq || parallelMode !== layout) return;
    if (layout === "beside") insertBesideTranslation(block, translated);
    else insertParallelTranslation(block, translated);
  }
}

function hideParallelReading(): void {
  parallelSeq += 1;
  parallelMode = "off";
  document.querySelectorAll(`.${PARALLEL_BESIDE_HOST_CLASS}`).forEach((node) => {
    if (node instanceof HTMLElement) restoreBesideHost(node);
  });
  document.querySelectorAll(`.${PARALLEL_CLASS}`).forEach((node) => node.remove());
}

function restoreBesideHost(block: HTMLElement): void {
  const original = block.querySelector(`:scope > .${PARALLEL_BESIDE_ORIGINAL_CLASS}`);
  if (original) {
    while (original.firstChild) block.insertBefore(original.firstChild, original);
    original.remove();
  }
  block.classList.remove(PARALLEL_BESIDE_HOST_CLASS);
}

function collectParallelBlocks(): HTMLElement[] {
  const root = readableRoot ?? document.body;
  const blocks: HTMLElement[] = [];
  root.querySelectorAll(PARALLEL_BLOCK_SELECTOR).forEach((node) => {
    if (!(node instanceof HTMLElement)) return;
    if (node.closest(`#${POPOVER_ID}, .${PARALLEL_CLASS}, ${CHROME_SELECTOR}`)) return;
    if (skipParallelReference(node)) return;
    if (skipParallelCategory(node)) return;
    if (skipParallelInfobox(node)) return;
    if (skipParallelSpoken(node)) return;
    if (skipParallelHidden(node)) return;
    if (skipParallelTag(node)) return;
    if (skipParallelButton(node)) return;
    if (skipParallelNote(node)) return;
    if (node.querySelector(PARALLEL_BLOCK_SELECTOR)) return;
    blocks.push(node);
  });
  return blocks;
}

function blockSourceText(block: HTMLElement): string {
  const clone = block.cloneNode(true);
  if (!(clone instanceof HTMLElement)) return (block.innerText ?? "").trim();
  clone.querySelectorAll(`.${PARALLEL_CLASS}`).forEach((node) => node.remove());
  return (clone.innerText || clone.textContent || "").trim();
}

function insertBesideTranslation(block: HTMLElement, text: string): void {
  if (block.classList.contains(PARALLEL_BESIDE_HOST_CLASS)) return;
  const original = document.createElement("span");
  original.className = PARALLEL_BESIDE_ORIGINAL_CLASS;
  while (block.firstChild) original.append(block.firstChild);
  const line = document.createElement("span");
  line.className = `${PARALLEL_CLASS} tsumugi-beside`;
  line.textContent = text;
  block.classList.add(PARALLEL_BESIDE_HOST_CLASS);
  block.append(original, line);
}

async function translateBlock(text: string): Promise<string> {
  const sourceLang = resolveSourceLanguage(text, text, pageLanguage);
  const translated = await send<TranslateResponse>({
    type: "translate",
    payload: { text, sourceLang },
  });
  if (!translated || translated.failed || !translated.text) {
    return "翻訳できませんでした";
  }
  return translated.text;
}

function insertParallelTranslation(block: HTMLElement, text: string): void {
  if (block.nextElementSibling?.classList.contains(PARALLEL_CLASS)) return;
  const line = document.createElement("p");
  line.className = PARALLEL_CLASS;
  line.textContent = text;
  block.insertAdjacentElement("afterend", line);
}

function mountTouchControls(): void {
  if (window !== window.top) return;
  if (document.getElementById("tsumugi-touch")) return;
  const bar = document.createElement("div");
  bar.id = "tsumugi-touch";
  bar.append(touchButton("下", "below"), touchButton("横", "beside"));
  document.body.append(bar);
}

function touchButton(label: string, layout: "below" | "beside"): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    void toggleParallelReading(layout);
  });
  return button;
}

function nearbyText(anchor?: HTMLElement): string {
  if (anchor) return anchor.parentElement?.textContent ?? anchor.textContent ?? "";
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return "";
  const node = selection.getRangeAt(0).commonAncestorContainer;
  const element = node instanceof HTMLElement ? node : node.parentElement;
  return element?.textContent ?? "";
}
