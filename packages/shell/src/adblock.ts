const AD_HOSTS = [
  "doubleclick.net",
  "googlesyndication.com",
  "googleadservices.com",
  "googletagservices.com",
  "adservice.google.com",
  "adnxs.com",
  "ads-twitter.com",
  "ads.linkedin.com",
  "scorecardresearch.com",
  "taboola.com",
  "outbrain.com",
  "adsafeprotected.com",
  "moatads.com",
  "amazon-adsystem.com",
  "criteo.com",
  "criteo.net",
  "pubmatic.com",
  "rubiconproject.com",
  "openx.net",
  "advertising.com",
  "adform.net",
  "smartadserver.com",
  "2mdn.net",
] as const;

const AD_PATHS = ["/pagead/", "/pagead2/", "/adsbygoogle", "/adserver/", "/adservice/"];

export function shouldBlockRequest(url: string, resourceType = "other"): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  if (isLoopback(parsed.hostname)) return false;

  const host = parsed.hostname.toLowerCase();
  if (AD_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`))) {
    return true;
  }

  if (resourceType === "mainFrame") return false;

  const path = parsed.pathname.toLowerCase();
  return AD_PATHS.some((pattern) => path.includes(pattern));
}

function isLoopback(hostname: string): boolean {
  return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "::1";
}
