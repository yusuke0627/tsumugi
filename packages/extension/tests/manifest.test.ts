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

  it("keeps the unpacked key and declares PNG icons for the toolbar", () => {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
      key?: string;
      icons?: Record<string, string>;
      action?: { default_icon?: Record<string, string> };
    };
    expect(manifest.key).toMatch(/^MIIBIjAN/);
    expect(manifest.icons).toEqual({
      "16": "icons/icon16.png",
      "32": "icons/icon32.png",
      "48": "icons/icon48.png",
      "128": "icons/icon128.png",
    });
    expect(manifest.action?.default_icon).toEqual(manifest.icons);
    for (const relative of Object.values(manifest.icons ?? {})) {
      const bytes = readFileSync(path.resolve(path.dirname(manifestPath), relative));
      expect(bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
    }
  });
});
