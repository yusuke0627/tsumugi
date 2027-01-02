export const PHONE_ORIGIN_KEY = "phoneTranslateOrigin";
export const PHONE_TOKEN_KEY = "phoneTranslateToken";
export const MIN_PHONE_TOKEN_LENGTH = 16;

export interface PhoneTranslateSettings {
  origin: string;
  token: string;
}

export function parsePhoneOrigin(raw: string): string | undefined {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    if (url.username || url.password) return undefined;
    if (!url.hostname) return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

export function parsePhoneToken(raw: string): string | undefined {
  const token = raw.trim();
  if (token.length < MIN_PHONE_TOKEN_LENGTH) return undefined;
  return token;
}

export function hostPermissionForOrigin(origin: string): string {
  return `${origin}/*`;
}

export function readPhoneSettings(stored: Record<string, unknown>): PhoneTranslateSettings | undefined {
  const origin = typeof stored[PHONE_ORIGIN_KEY] === "string" ? parsePhoneOrigin(stored[PHONE_ORIGIN_KEY]) : undefined;
  const token = typeof stored[PHONE_TOKEN_KEY] === "string" ? parsePhoneToken(stored[PHONE_TOKEN_KEY]) : undefined;
  if (!origin || !token) return undefined;
  return { origin, token };
}
