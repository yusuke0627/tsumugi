import type { LanguageCode } from "@tsumugi/core";

export const PROMPT_TIMEOUT_MS = 4000;
export const MAX_GLOSS_CHARS = 40;

const LANGUAGE_OPTIONS = {
  expectedInputs: [{ type: "text", languages: ["en", "ja"] }],
  expectedOutputs: [{ type: "text", languages: ["en", "ja"] }],
};

interface LanguageModelSession {
  prompt(input: string): Promise<string>;
  destroy?: () => void;
}

interface LanguageModelStatic {
  availability(options: typeof LANGUAGE_OPTIONS): Promise<string>;
  create(options: typeof LANGUAGE_OPTIONS): Promise<LanguageModelSession>;
}

export function acceptGloss(term: string, gloss: string | undefined): string | undefined {
  const text = gloss?.trim() ?? "";
  if (!text) return undefined;
  if (text === term.trim()) return undefined;
  if ([...text].length > MAX_GLOSS_CHARS) return undefined;
  if (/[。！？.!?\n]/.test(text)) return undefined;
  if (/\s/.test(text)) return undefined;
  if (/(です|ます|でした|ました)$/.test(text)) return undefined;
  return text;
}

export async function askShortSense(input: {
  term: string;
  sentence: string;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
}): Promise<string | undefined> {
  const api = (globalThis as { LanguageModel?: LanguageModelStatic }).LanguageModel;
  if (!api) return undefined;

  try {
    const availability = await withTimeout(api.availability(LANGUAGE_OPTIONS), PROMPT_TIMEOUT_MS);
    if (availability !== "available") return undefined;
    const session = await withTimeout(api.create(LANGUAGE_OPTIONS), PROMPT_TIMEOUT_MS);
    if (!session) return undefined;
    try {
      const prompt = `次の文の「${input.term}」を${input.targetLang === "ja" ? "日本語" : "英語"}で短く訳してください。訳だけを返してください。\n${input.sentence}`;
      const answer = await withTimeout(session.prompt(prompt), PROMPT_TIMEOUT_MS);
      return acceptGloss(input.term, answer);
    } finally {
      session.destroy?.();
    }
  } catch {
    return undefined;
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
