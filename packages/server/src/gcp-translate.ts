import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { GoogleAuth } from "google-auth-library";
import {
  isLanguageCode,
  targetLanguageFor,
  type LanguageCode,
} from "@tsumugi/core";

export const GCP_TRANSLATE_BACKEND = "gcp-translate" as const;
export const MAX_TRANSLATE_CHARS = 5_000;

const QUALITY_MODEL = "general/translation-llm";
const FALLBACK_MODEL = "general/nmt";
const AUTH_SCOPE = "https://www.googleapis.com/auth/cloud-platform";

export interface GcpTranslateRequest {
  text: string;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
}

export interface GcpTranslateResult {
  text: string;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  backend: typeof GCP_TRANSLATE_BACKEND;
  model: string;
}

export interface GcpTranslateStatus {
  available: boolean;
  backend: typeof GCP_TRANSLATE_BACKEND | null;
}

export interface TranslateService {
  status(): Promise<GcpTranslateStatus>;
  translate(request: GcpTranslateRequest): Promise<GcpTranslateResult>;
}

export interface GcpTranslateDeps {
  getAccessToken: () => Promise<string>;
  getProjectId: () => Promise<string>;
  fetchImpl?: typeof fetch;
  enabled?: boolean;
}

export class GcpTranslateError extends Error {
  readonly status: number;

  constructor(message: string, status = 503) {
    super(message);
    this.name = "GcpTranslateError";
    this.status = status;
  }
}

export function gcpTranslateEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.TSUMUGI_GCP_TRANSLATE !== "0";
}

export function createDefaultTranslateService(
  env: NodeJS.ProcessEnv = process.env,
): TranslateService {
  if (!gcpTranslateEnabled(env)) return unavailableTranslateService();
  return new GcpTranslateClient(defaultGcpDeps(env));
}

export function unavailableTranslateService(): TranslateService {
  return {
    async status() {
      return { available: false, backend: null };
    },
    async translate() {
      throw new GcpTranslateError("gcp unavailable");
    },
  };
}

export class GcpTranslateClient implements TranslateService {
  private readonly fetchImpl: typeof fetch;
  private cachedToken: { value: string; expiresAt: number } | null = null;
  private cachedProjectId: string | null = null;

  constructor(private readonly deps: GcpTranslateDeps) {
    this.fetchImpl = deps.fetchImpl ?? fetch;
  }

  async status(): Promise<GcpTranslateStatus> {
    if (this.deps.enabled === false) return { available: false, backend: null };
    try {
      await this.accessToken();
      await this.projectId();
      return { available: true, backend: GCP_TRANSLATE_BACKEND };
    } catch {
      return { available: false, backend: null };
    }
  }

  async translate(request: GcpTranslateRequest): Promise<GcpTranslateResult> {
    if (this.deps.enabled === false) {
      throw new GcpTranslateError("gcp unavailable");
    }
    const text = request.text.trim();
    if (!text) throw new GcpTranslateError("text is required", 400);
    if (text.length > MAX_TRANSLATE_CHARS) {
      throw new GcpTranslateError("text is too long", 400);
    }

    try {
      return await this.translateWithModel(request, QUALITY_MODEL);
    } catch (error) {
      if (error instanceof GcpTranslateError && error.status === 400) throw error;
      try {
        return await this.translateWithModel(request, FALLBACK_MODEL);
      } catch (fallbackError) {
        if (fallbackError instanceof GcpTranslateError) throw fallbackError;
        throw new GcpTranslateError("gcp unavailable");
      }
    }
  }

  private async translateWithModel(
    request: GcpTranslateRequest,
    modelName: string,
  ): Promise<GcpTranslateResult> {
    const token = await this.accessToken();
    const projectId = await this.projectId();
    const model = `projects/${projectId}/locations/global/models/${modelName}`;
    const response = await this.fetchImpl(
      `https://translation.googleapis.com/v3/projects/${projectId}/locations/global:translateText`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          "x-goog-user-project": projectId,
        },
        body: JSON.stringify({
          contents: [request.text.trim()],
          mimeType: "text/plain",
          sourceLanguageCode: request.sourceLang,
          targetLanguageCode: request.targetLang,
          model,
        }),
      },
    );

    if (!response.ok) {
      throw new GcpTranslateError("gcp unavailable", response.status >= 500 ? 503 : 502);
    }

    const payload: unknown = await response.json();
    const translated = readTranslatedText(payload);
    if (!translated) throw new GcpTranslateError("gcp unavailable", 502);
    return {
      text: translated,
      sourceLang: request.sourceLang,
      targetLang: request.targetLang,
      backend: GCP_TRANSLATE_BACKEND,
      model: modelName,
    };
  }

  private async accessToken(): Promise<string> {
    const now = Date.now();
    if (this.cachedToken && this.cachedToken.expiresAt > now + 30_000) {
      return this.cachedToken.value;
    }
    let value: string;
    try {
      value = (await this.deps.getAccessToken()).trim();
    } catch {
      throw new GcpTranslateError("gcp unavailable");
    }
    if (!value) throw new GcpTranslateError("gcp unavailable");
    this.cachedToken = { value, expiresAt: now + 45 * 60_000 };
    return value;
  }

  private async projectId(): Promise<string> {
    if (this.cachedProjectId) return this.cachedProjectId;
    let value: string;
    try {
      value = (await this.deps.getProjectId()).trim();
    } catch {
      throw new GcpTranslateError("gcp unavailable");
    }
    if (!value) throw new GcpTranslateError("gcp unavailable");
    this.cachedProjectId = value;
    return value;
  }
}

export function parseTranslateRequest(body: Record<string, unknown>): GcpTranslateRequest {
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) throw new GcpTranslateError("text is required", 400);
  if (text.length > MAX_TRANSLATE_CHARS) throw new GcpTranslateError("text is too long", 400);

  const sourceLang = isLanguageCode(body.sourceLang) ? body.sourceLang : "en";
  const targetLang = isLanguageCode(body.targetLang)
    ? body.targetLang
    : targetLanguageFor(sourceLang);
  return { text, sourceLang, targetLang };
}

function defaultGcpDeps(env: NodeJS.ProcessEnv): GcpTranslateDeps {
  const auth = new GoogleAuth({ scopes: [AUTH_SCOPE] });
  return {
    async getAccessToken() {
      const client = await auth.getClient();
      const token = await client.getAccessToken();
      const value = typeof token === "string" ? token : token?.token;
      if (!value) throw new Error("adc token missing");
      return value;
    },
    async getProjectId() {
      const fromEnv = env.TSUMUGI_GCP_PROJECT?.trim();
      if (fromEnv) return fromEnv;
      try {
        const projectId = await auth.getProjectId();
        if (projectId) return projectId;
      } catch {
        // Fall through to the ADC quota project. LaunchAgent PATH often lacks gcloud.
      }
      const quotaProject = await readAdcQuotaProject(env);
      if (!quotaProject) throw new Error("gcp project missing");
      return quotaProject;
    },
  };
}

async function readAdcQuotaProject(env: NodeJS.ProcessEnv): Promise<string | undefined> {
  const adcPath =
    env.GOOGLE_APPLICATION_CREDENTIALS?.trim() ||
    path.join(os.homedir(), ".config", "gcloud", "application_default_credentials.json");
  try {
    const parsed: unknown = JSON.parse(await readFile(adcPath, "utf8"));
    if (!parsed || typeof parsed !== "object") return undefined;
    const quota = (parsed as { quota_project_id?: unknown }).quota_project_id;
    return typeof quota === "string" && quota.trim() ? quota.trim() : undefined;
  } catch {
    return undefined;
  }
}

function readTranslatedText(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const translations = (payload as { translations?: unknown }).translations;
  if (!Array.isArray(translations) || translations.length === 0) return undefined;
  const first = translations[0];
  if (!first || typeof first !== "object") return undefined;
  const text = (first as { translatedText?: unknown }).translatedText;
  return typeof text === "string" && text.trim() ? text : undefined;
}
