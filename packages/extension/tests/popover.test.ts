import { describe, expect, it } from "vitest";
import {
  POPOVER_FAILED_TEXT,
  POPOVER_FALLBACK_NOTE,
  POPOVER_WAITING_TEXT,
  needsModelWait,
  popoverLines,
  popoverViewForResult,
} from "../src/popover.ts";

describe("needsModelWait", () => {
  it("asks for a waiting state while the model is downloadable or downloading", () => {
    expect(needsModelWait("downloadable")).toBe(true);
    expect(needsModelWait("downloading")).toBe(true);
  });

  it("does not wait when the model is already available or missing", () => {
    expect(needsModelWait("available")).toBe(false);
    expect(needsModelWait("unavailable")).toBe(false);
    expect(needsModelWait(undefined)).toBe(false);
  });
});

describe("popover display", () => {
  it("shows a short waiting line while the model is prepared", () => {
    expect(popoverLines({ kind: "waiting" })).toEqual({ text: POPOVER_WAITING_TEXT });
  });

  it("keeps a successful on-device translation as the small gloss only", () => {
    const view = popoverViewForResult({ text: "理解", backend: "chrome-translator" });
    expect(view).toEqual({ kind: "translated", text: "理解" });
    expect(popoverLines(view)).toEqual({ text: "理解" });
  });

  it("marks a dictionary fallback so the failure is visible", () => {
    const view = popoverViewForResult({ text: "文脈", backend: "local-dictionary" });
    expect(view).toEqual({ kind: "fallback", text: "文脈" });
    expect(popoverLines(view)).toEqual({ text: "文脈", note: POPOVER_FALLBACK_NOTE });
  });

  it("shows a short failure when translation cannot run", () => {
    const view = popoverViewForResult({ failed: true });
    expect(view).toEqual({ kind: "failed" });
    expect(popoverLines(view)).toEqual({ text: POPOVER_FAILED_TEXT });
  });
});
