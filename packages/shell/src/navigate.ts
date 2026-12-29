import path from "node:path";
import { pathToFileURL } from "node:url";

const ALLOWED_PROTOCOLS = new Set(["http:", "https:", "file:"]);

export function resolveAddress(input: string): string | undefined {
  const trimmed = input.trim();
  if (!trimmed) return undefined;
  if (/^(javascript|data|chrome):/i.test(trimmed)) return undefined;

  if (/^view-source:/i.test(trimmed)) {
    const inner = resolveAddress(trimmed.slice("view-source:".length));
    if (!inner || /^view-source:/i.test(inner)) return undefined;
    return `view-source:${inner}`;
  }

  if (/^(https?|file):/i.test(trimmed)) {
    return allowedUrl(trimmed);
  }

  if (path.isAbsolute(trimmed)) {
    return pathToFileURL(trimmed).href;
  }

  if (/^localhost(?::\d+)?(?:[/?#].*)?$/i.test(trimmed) || /^127\.0\.0\.1(?::\d+)?(?:[/?#].*)?$/.test(trimmed)) {
    return allowedUrl(`http://${trimmed}`);
  }

  if (/^[\w.-]+\.[a-z]{2,}(?::\d+)?(?:[/:?#].*)?$/i.test(trimmed)) {
    return allowedUrl(`https://${trimmed}`);
  }

  return undefined;
}

export function isAllowedNavigation(url: string): boolean {
  if (url.startsWith("view-source:")) {
    const inner = url.slice("view-source:".length);
    if (inner.startsWith("view-source:")) return false;
    return isAllowedNavigation(inner);
  }
  try {
    return ALLOWED_PROTOCOLS.has(new URL(url).protocol);
  } catch {
    return false;
  }
}

export function isReadableFrameUrl(url: string): boolean {
  if (isAllowedNavigation(url)) return true;
  if (url === "about:srcdoc" || url === "about:blank") return true;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "blob:") return false;
    if (parsed.origin !== "null") {
      return ALLOWED_PROTOCOLS.has(new URL(parsed.origin).protocol);
    }
    return /^(https?|file):/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

function allowedUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    return ALLOWED_PROTOCOLS.has(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}
