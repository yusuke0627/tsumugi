export interface ArticlePageInput {
  url: string;
  title?: string;
  body: string;
}

export function isArticlePage(input: ArticlePageInput): boolean {
  const parsed = parsePageUrl(input.url);
  if (!parsed) return false;
  if (isSearchResults(parsed)) return false;
  if (isGitHub(parsed)) return false;
  if (isDashboardLike(parsed, input.title ?? "", input.body)) return false;
  return true;
}

function parsePageUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

function hostnameOf(url: URL): string {
  return url.hostname.replace(/^www\./, "").toLowerCase();
}

function isSearchResults(url: URL): boolean {
  const host = hostnameOf(url);
  const path = url.pathname.toLowerCase();
  if (isGoogleHost(host)) {
    return path === "/search" || path.startsWith("/search/");
  }
  if (host === "bing.com" || host.endsWith(".bing.com")) {
    return path === "/search" || path.startsWith("/search/");
  }
  if (host === "duckduckgo.com" || host.endsWith(".duckduckgo.com")) {
    return true;
  }
  if (host === "search.yahoo.com") {
    return true;
  }
  return false;
}

function isGoogleHost(host: string): boolean {
  return host === "google.com" || host.endsWith(".google.com") || /(^|\.)google\./.test(host);
}

function isGitHub(url: URL): boolean {
  const host = hostnameOf(url);
  return host === "github.com" || host.endsWith(".github.com");
}

function isDashboardLike(url: URL, title: string, body: string): boolean {
  const host = hostnameOf(url);
  const path = url.pathname.toLowerCase();
  if (/^(app|dashboard|admin|console)\./.test(host)) return true;
  if (/\/(dashboard|admin|console)(\/|$)/.test(path)) return true;
  if (/\bdashboard\b/i.test(title)) return true;
  return looksLikeAppChrome(body);
}

function looksLikeAppChrome(body: string): boolean {
  const lines = body
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length < 8) return false;
  const shortLines = lines.filter((line) => line.length < 32).length;
  const sentences = body.match(/[.!?]/g)?.length ?? 0;
  return shortLines / lines.length >= 0.7 && sentences < 3;
}
