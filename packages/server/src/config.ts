import os from "node:os";
import path from "node:path";

export const DEFAULT_HOST = "127.0.0.1";
export const DEFAULT_PORT = 17321;

export interface ServerConfig {
  host: string;
  port: number;
  dbPath: string;
}

export function resolveConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const host = env.TSUMUGI_HOST?.trim() || DEFAULT_HOST;
  if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1") {
    throw new Error(`tsumugi server must bind to loopback only, received: ${host}`);
  }

  const port = Number.parseInt(env.TSUMUGI_PORT ?? String(DEFAULT_PORT), 10);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`invalid TSUMUGI_PORT: ${env.TSUMUGI_PORT}`);
  }

  const dbPath =
    env.TSUMUGI_DB_PATH?.trim() ||
    path.join(os.homedir(), ".tsumugi", "tsumugi.sqlite");

  return { host: host === "localhost" ? "127.0.0.1" : host, port, dbPath };
}
