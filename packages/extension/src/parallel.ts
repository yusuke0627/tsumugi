export const PARALLEL_CLASS = "tsumugi-parallel";
export const PARALLEL_BLOCK_SELECTOR = "p, li, blockquote, h1, h2, h3";

export type ParallelMode = "off" | "showing";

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
