import type { ExtractedArticle } from "./types.js";

const ENTITY_MAP: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

export const READABLE_SELECTORS = [
  "article",
  "[role='main']",
  "main",
  "#mw-content-text",
  "#content",
  ".post-content",
  ".article-body",
  ".entry-content",
] as const;

export const CHROME_SELECTOR =
  "nav, header, footer, aside, [role='navigation'], [role='banner'], [role='contentinfo'], [role='complementary'], form, iframe, noscript, style, script, svg, #mw-navigation, #mw-panel, .sidebar, .navbox, .mw-editsection, .mw-jump-link, .mw-jump";

const CHROME_TAGS = ["nav", "header", "footer", "aside", "form", "iframe", "noscript", "svg", "script", "style"];

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    if (entity.startsWith("#")) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    return ENTITY_MAP[entity] ?? full;
  });
}

export function htmlToText(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
      .replace(/<(br|\/p|\/div|\/h[1-6]|\/li|\/tr)[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/\u00a0/g, " ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/[ \t]{2,}/g, " ")
      .trim(),
  );
}

export function stripChromeHtml(html: string): string {
  let cleaned = html;
  for (const tag of CHROME_TAGS) {
    const re = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, "gi");
    cleaned = cleaned.replace(re, " ");
  }
  return cleaned
    .replace(/<[^>]*\b(role)=["'](navigation|banner|contentinfo|complementary)["'][^>]*>[\s\S]*?<\/[^>]+>/gi, " ")
    .replace(/<[^>]*(id|class)=["'][^"']*(mw-navigation|mw-panel|sidebar|navbox|mw-editsection)[^"']*["'][^>]*>[\s\S]*?<\/[^>]+>/gi, " ");
}

function firstMatch(html: string, pattern: RegExp): string | undefined {
  return html.match(pattern)?.[1];
}

function collectHtmlCandidates(html: string): string[] {
  const candidates: string[] = [];
  const patterns = [
    /<article\b[^>]*>([\s\S]*?)<\/article>/gi,
    /<[^>]*\brole=["']main["'][^>]*>([\s\S]*?)<\/[^>]+>/gi,
    /<main\b[^>]*>([\s\S]*?)<\/main>/gi,
    /<[^>]*\bid=["']mw-content-text["'][^>]*>([\s\S]*?)<\/[^>]+>/gi,
    /<[^>]*\bid=["']content["'][^>]*>([\s\S]*?)<\/[^>]+>/gi,
    /<[^>]*\bclass=["'][^"']*(post-content|article-body|entry-content)[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/gi,
  ];

  for (const pattern of patterns) {
    for (const match of html.matchAll(pattern)) {
      const chunk = match[2] ?? match[1];
      if (chunk) candidates.push(chunk);
    }
  }

  const body = firstMatch(html, /<body\b[^>]*>([\s\S]*?)<\/body>/i);
  if (body) candidates.push(body);
  candidates.push(html);
  return candidates;
}

export function scoreReadableText(text: string): number {
  const words = text.match(/[A-Za-z]+(?:['’][A-Za-z]+)?/g) ?? [];
  const paragraphs = text.split(/\n{2,}/).filter((part) => part.trim().length >= 40).length;
  return text.length + words.length * 4 + paragraphs * 40;
}

export function pickBestReadableText(candidates: readonly string[]): string {
  let best = "";
  let bestScore = -1;
  for (const candidate of candidates) {
    const text = cleanArticleText(htmlToText(stripChromeHtml(candidate)));
    const score = scoreReadableText(text);
    if (score > bestScore) {
      best = text;
      bestScore = score;
    }
  }
  return best;
}

export function extractArticleFromHtml(html: string, url: string): ExtractedArticle {
  const title =
    htmlToText(firstMatch(html, /<title[^>]*>([\s\S]*?)<\/title>/i) ?? "") ||
    htmlToText(firstMatch(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i) ?? "") ||
    url;

  return {
    url,
    title,
    body: pickBestReadableText(collectHtmlCandidates(html)),
  };
}

export function extractArticleFromDocument(input: {
  url: string;
  title: string;
  bodyText: string;
}): ExtractedArticle {
  return {
    url: input.url,
    title: input.title.trim() || input.url,
    body: cleanArticleText(input.bodyText),
  };
}

export function cleanArticleText(text: string): string {
  return stripCssFragments(text)
    .replace(/\bJump to (?:content|navigation|search)\b/gi, " ")
    .replace(/\s*\[edit(?:\s+source)?\]/gi, "")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\s+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function stripCssFragments(text: string): string {
  let result = "";
  let index = 0;
  while (index < text.length) {
    const open = text.indexOf("{", index);
    if (open === -1) {
      result += text.slice(index);
      break;
    }
    const close = findMatchingBrace(text, open);
    const block = close === -1 ? "" : text.slice(open, close + 1);
    if (close === -1 || !looksLikeCssBlock(block)) {
      result += text.slice(index, open + 1);
      index = open + 1;
      continue;
    }
    const selectorStart = findCssSelectorStart(text, index, open);
    result += text.slice(index, selectorStart);
    index = close + 1;
  }
  return result;
}

function findMatchingBrace(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === "{") depth += 1;
    else if (text[i] === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function looksLikeCssBlock(block: string): boolean {
  return /:[^;{}]+;/.test(block) || /:[^;{}]+}/.test(block);
}

function findCssSelectorStart(text: string, from: number, open: number): number {
  let start = open;
  while (start > from && isCssSelectorChar(text[start - 1] ?? "")) {
    start -= 1;
  }
  const span = text.slice(start, open);
  const marker = span.search(/[@.#[:]/);
  if (marker === -1) return open;
  let selectorStart = start + marker;
  const element = text.slice(from, selectorStart).match(/(?:^|[^A-Za-z])((?:html|body)\b)\s*$/i);
  if (element?.[1]) selectorStart -= element[1].length;
  const selector = text.slice(selectorStart, open).trim();
  return looksLikeCssSelector(selector) ? selectorStart : open;
}

function isCssSelectorChar(value: string): boolean {
  return /[@.#:\w[\]"'=\-*+~>, \t():]/.test(value);
}

function looksLikeCssSelector(selector: string): boolean {
  return Boolean(selector) && /[.#:@\[]/.test(selector) && /^[@.#:\w[\]"'=\-*+~>, \t():]+$/.test(selector);
}
