import type { ChromeTranslatorAvailability, TranslateBackendName } from "./protocol.js";

export const POPOVER_WAITING_TEXT = "翻訳モデルを準備しています…";
export const POPOVER_FALLBACK_NOTE = "内蔵辞書";

export type PopoverView =
  | { kind: "waiting" }
  | { kind: "translated"; text: string }
  | { kind: "fallback"; text: string };

export function needsModelWait(availability: ChromeTranslatorAvailability | undefined): boolean {
  return availability === "downloadable" || availability === "downloading";
}

export function popoverViewForResult(result: {
  text: string;
  backend: TranslateBackendName;
}): PopoverView {
  if (result.backend === "local-dictionary") {
    return { kind: "fallback", text: result.text };
  }
  return { kind: "translated", text: result.text };
}

export function popoverLines(view: PopoverView): { text: string; note?: string } {
  switch (view.kind) {
    case "waiting":
      return { text: POPOVER_WAITING_TEXT };
    case "translated":
      return { text: view.text };
    case "fallback":
      return { text: view.text, note: POPOVER_FALLBACK_NOTE };
  }
}
