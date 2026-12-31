import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const manifestPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../manifest.json");

describe("extension manifest", () => {
  it("injects the reader into matching iframes, including related blank and blob frames", () => {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
      content_scripts?: Array<{
        matches?: string[];
        all_frames?: boolean;
        match_about_blank?: boolean;
        match_origin_as_fallback?: boolean;
      }>;
    };
    const scripts = manifest.content_scripts ?? [];
    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) {
      expect(script.matches).toEqual(["http://*/*", "https://*/*"]);
      expect(script.all_frames).toBe(true);
      expect(script.match_about_blank).toBe(true);
      expect(script.match_origin_as_fallback).toBe(true);
    }
  });

  it("keeps the PC loopback permission and asks for a phone origin only when saved", () => {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
      host_permissions?: string[];
      optional_host_permissions?: string[];
    };
    expect(manifest.host_permissions).toEqual(["http://127.0.0.1:17321/*"]);
    expect(manifest.optional_host_permissions).toEqual(["http://*/*", "https://*/*"]);
  });
});
