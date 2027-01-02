import type http from "node:http";
import { createDefaultTranslateService, type TranslateService } from "./gcp-translate.js";
import { createPhoneTranslateServer } from "./phone-http.js";
import {
  resolvePhoneTranslateConfig,
  type PhoneTranslateConfig,
} from "./phone-config.js";

export interface StartedPhoneTranslateServer {
  origin: string;
  server: http.Server;
}

export function phoneTranslateOrigin(config: Pick<PhoneTranslateConfig, "host" | "port">): string {
  const host = config.host === "0.0.0.0" || config.host === "::" ? "127.0.0.1" : config.host;
  return `http://${host}:${config.port}`;
}

export async function startPhoneTranslateServer(
  config: PhoneTranslateConfig,
  translator: TranslateService = createDefaultTranslateService(),
): Promise<StartedPhoneTranslateServer> {
  const server = createPhoneTranslateServer(translator, config.token);
  await listen(server, config.host, config.port);
  return { origin: phoneTranslateOrigin(config), server };
}

export async function startPhoneTranslateServerIfEnabled(
  env: NodeJS.ProcessEnv = process.env,
  translator?: TranslateService,
): Promise<StartedPhoneTranslateServer | null> {
  const config = await resolvePhoneTranslateConfig(env);
  if (!config) return null;
  return translator
    ? startPhoneTranslateServer(config, translator)
    : startPhoneTranslateServer(config);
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
