import type http from "node:http";
import { resolveConfig, type ServerConfig } from "./config.js";
import { TsumugiStore } from "./db.js";
import { createTsumugiServer } from "./http.js";
import type { TranslateService } from "./gcp-translate.js";

export function serverOrigin(config: Pick<ServerConfig, "host" | "port">): string {
  return `http://${config.host}:${config.port}`;
}

export async function pingHealth(origin: string, timeoutMs = 400): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${origin}/health`, { signal: controller.signal });
    if (!response.ok) return false;
    const body = (await response.json()) as { ok?: boolean; service?: string };
    return body.ok === true && body.service === "tsumugi";
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export interface StartedServer {
  alreadyRunning: boolean;
  origin: string;
  server?: http.Server;
  store?: TsumugiStore;
}

export async function startServer(
  config: ServerConfig = resolveConfig(),
  translator?: TranslateService,
): Promise<StartedServer> {
  const origin = serverOrigin(config);
  if (await pingHealth(origin)) {
    return { alreadyRunning: true, origin };
  }

  const store = new TsumugiStore(config.dbPath);
  const server = translator ? createTsumugiServer(store, translator) : createTsumugiServer(store);

  try {
    await listen(server, config.host, config.port);
  } catch (error) {
    store.close();
    if (isAddressInUse(error) && (await pingHealth(origin))) {
      return { alreadyRunning: true, origin };
    }
    throw error;
  }

  return { alreadyRunning: false, origin, server, store };
}

function listen(server: http.Server, host: string, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (error: Error) => {
      server.off("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.off("error", onError);
      resolve();
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, host);
  });
}

function isAddressInUse(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "EADDRINUSE");
}
