import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export const DEFAULT_PHONE_HOST = "0.0.0.0";
export const DEFAULT_PHONE_PORT = 17322;
export const MIN_TRANSLATE_TOKEN_LENGTH = 16;

export interface PhoneTranslateConfig {
  host: string;
  port: number;
  token: string;
}

export function phoneTranslateEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.TSUMUGI_PHONE_TRANSLATE === "1";
}

export function defaultPhoneTokenPath(env: NodeJS.ProcessEnv = process.env): string {
  const fromEnv = env.TSUMUGI_TRANSLATE_TOKEN_PATH?.trim();
  if (fromEnv) return fromEnv;
  return path.join(os.homedir(), ".tsumugi", "phone-translate-token");
}

export async function resolvePhoneTranslateConfig(
  env: NodeJS.ProcessEnv = process.env,
): Promise<PhoneTranslateConfig | null> {
  if (!phoneTranslateEnabled(env)) return null;

  const host = env.TSUMUGI_PHONE_HOST?.trim() || DEFAULT_PHONE_HOST;
  const port = Number.parseInt(env.TSUMUGI_PHONE_PORT ?? String(DEFAULT_PHONE_PORT), 10);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`invalid TSUMUGI_PHONE_PORT: ${env.TSUMUGI_PHONE_PORT}`);
  }

  const token = await resolveTranslateToken(env);
  return { host, port, token };
}

export async function resolveTranslateToken(env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const fromEnv = env.TSUMUGI_TRANSLATE_TOKEN?.trim();
  if (fromEnv) return assertTranslateToken(fromEnv);

  const tokenPath = defaultPhoneTokenPath(env);
  try {
    const existing = (await readFile(tokenPath, "utf8")).trim();
    if (existing) return assertTranslateToken(existing);
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }

  const created = randomBytes(32).toString("hex");
  await mkdir(path.dirname(tokenPath), { recursive: true });
  await writeFile(tokenPath, `${created}\n`, { encoding: "utf8", mode: 0o600 });
  return created;
}

export function assertTranslateToken(token: string): string {
  if (token.length < MIN_TRANSLATE_TOKEN_LENGTH) {
    throw new Error("translate token is too short");
  }
  return token;
}

function isNotFound(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "ENOENT");
}
