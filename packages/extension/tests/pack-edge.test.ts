import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const extensionRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const zipPath = path.join(extensionRoot, "edge-package", "tsumugi-edge.zip");

describe("Edge add-on package", () => {
  let extractDir = "";

  beforeAll(() => {
    execFileSync("npm", ["run", "build"], { cwd: extensionRoot, stdio: "pipe" });
    execFileSync("npm", ["run", "pack:edge"], { cwd: extensionRoot, stdio: "pipe" });
    extractDir = mkdtempSync(path.join(tmpdir(), "tsumugi-edge-"));
    execFileSync("unzip", ["-q", zipPath, "-d", extractDir]);
  });

  afterAll(() => {
    if (extractDir) rmSync(extractDir, { recursive: true, force: true });
  });

  it("puts a store-ready manifest at the zip root", () => {
    const manifest = JSON.parse(readFileSync(path.join(extractDir, "manifest.json"), "utf8")) as {
      key?: string;
      icons?: Record<string, string>;
      name?: string;
      manifest_version?: number;
    };
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.name).toBe("tsumugi");
    expect(manifest.key).toBeUndefined();
    expect(manifest.icons).toEqual({
      "16": "icons/icon16.png",
      "32": "icons/icon32.png",
      "48": "icons/icon48.png",
      "128": "icons/icon128.png",
    });
  });

  it("includes icon files and omits sourcemaps and credential values", () => {
    for (const size of ["16", "32", "48", "128"]) {
      const bytes = readFileSync(path.join(extractDir, "icons", `icon${size}.png`));
      expect(bytes.subarray(1, 4).toString()).toBe("PNG");
    }
    const listing = execFileSync("unzip", ["-Z1", zipPath], { encoding: "utf8" });
    expect(listing).toContain("manifest.json");
    expect(listing).not.toMatch(/\.map(?:\n|$)/);
    expect(listing).not.toMatch(/(?:^|\n)(?:stage\/|dist\/)/);

    const packed = ["manifest.json", "background.js", "content.js", "popup.js", "offscreen.js"]
      .map((name) => readFileSync(path.join(extractDir, name), "utf8"))
      .join("\n");
    expect(packed).not.toMatch(/BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY/);
    expect(packed).not.toMatch(/application_default_credentials/);
    expect(packed).not.toMatch(/AIza[0-9A-Za-z_-]{20,}/);
  });
});
