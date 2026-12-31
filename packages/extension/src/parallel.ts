export const PARALLEL_CLASS = "tsumugi-parallel";
export const PARALLEL_BESIDE_HOST_CLASS = "tsumugi-beside-host";
export const PARALLEL_BESIDE_ORIGINAL_CLASS = "tsumugi-beside-original";
export const PARALLEL_BLOCK_SELECTOR = "p, li, blockquote, h1, h2, h3";
export const PARALLEL_REFERENCE_SELECTOR = ".reflist, .mw-references-wrap, ol.references";
export const PARALLEL_CATEGORY_SELECTOR = "#catlinks";
export const PARALLEL_INFOBOX_SELECTOR = ".infobox";
export const PARALLEL_SPOKEN_SELECTOR = ".spoken-wikipedia";
export const PARALLEL_TAG_SELECTOR = "a[rel~='tag']";
export const PARALLEL_BUTTON_SELECTOR = "button";
export const PARALLEL_NOTE_SELECTOR = "[role='note']";

export type ParallelMode = "off" | "below" | "beside";

export function skipParallelReading(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    return host === "docs.google.com";
  } catch {
    return false;
  }
}

export function shouldTranslateBlockText(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length >= 2 && trimmed.length <= 4000;
}

export function skipParallelReference(node: { closest(selector: string): unknown }): boolean {
  return Boolean(node.closest(PARALLEL_REFERENCE_SELECTOR));
}

export function skipParallelCategory(node: { closest(selector: string): unknown }): boolean {
  return Boolean(node.closest(PARALLEL_CATEGORY_SELECTOR));
}

export function skipParallelInfobox(node: { closest(selector: string): unknown }): boolean {
  return Boolean(node.closest(PARALLEL_INFOBOX_SELECTOR));
}

export function skipParallelSpoken(node: { closest(selector: string): unknown }): boolean {
  return Boolean(node.closest(PARALLEL_SPOKEN_SELECTOR));
}

export function skipParallelHidden(node: {
  closest(selector: string): unknown;
  checkVisibility?(options?: { checkOpacity?: boolean; checkVisibilityCSS?: boolean }): boolean;
}): boolean {
  if (node.closest("[hidden], [aria-hidden='true']")) return true;
  if (typeof node.checkVisibility === "function") {
    return !node.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true });
  }
  return false;
}

export function skipParallelTag(node: {
  closest(selector: string): unknown;
  querySelector?(selector: string): unknown;
}): boolean {
  return Boolean(node.closest(PARALLEL_TAG_SELECTOR) || node.querySelector?.(PARALLEL_TAG_SELECTOR));
}

export function skipParallelButton(node: { closest(selector: string): unknown }): boolean {
  return Boolean(node.closest(PARALLEL_BUTTON_SELECTOR));
}

export function skipParallelNote(node: { closest(selector: string): unknown }): boolean {
  return Boolean(node.closest(PARALLEL_NOTE_SELECTOR));
}
