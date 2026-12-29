import { build } from "esbuild";
import { cp, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(root, "dist");

await mkdir(dist, { recursive: true });

const alias = {
  "@tsumugi/core": path.resolve(root, "../core/src/index.ts"),
  "@tsumugi/server": path.resolve(root, "../server/src/index.ts"),
};

await Promise.all([
  build({
    entryPoints: [path.join(root, "src/main.ts")],
    outfile: path.join(dist, "main.js"),
    bundle: true,
    platform: "node",
    format: "esm",
    sourcemap: true,
    target: "node22",
    alias,
    external: ["electron", "pdfjs-dist", "pdfjs-dist/legacy/build/pdf.mjs"],
    banner: {
      js: "import { createRequire as __tsumugiCreateRequire } from 'node:module'; const require = __tsumugiCreateRequire(import.meta.url);",
    },
  }),
  build({
    entryPoints: [path.join(root, "src/preload-page.ts")],
    outfile: path.join(dist, "preload-page.js"),
    bundle: true,
    platform: "node",
    format: "cjs",
    sourcemap: true,
    target: "node22",
    external: ["electron"],
  }),
  build({
    entryPoints: [path.join(root, "src/preload-chrome.ts")],
    outfile: path.join(dist, "preload-chrome.js"),
    bundle: true,
    platform: "node",
    format: "cjs",
    sourcemap: true,
    target: "node22",
    external: ["electron"],
  }),
  build({
    entryPoints: [path.join(root, "src/chrome.ts")],
    outfile: path.join(dist, "chrome.js"),
    bundle: true,
    platform: "browser",
    format: "esm",
    sourcemap: true,
    target: "chrome138",
  }),
  build({
    entryPoints: [path.join(root, "src/pdf-viewer.ts")],
    outfile: path.join(dist, "pdf-viewer.js"),
    bundle: true,
    platform: "browser",
    format: "esm",
    sourcemap: true,
    target: "chrome138",
  }),
]);

await Promise.all([
  cp(path.join(root, "src/chrome.html"), path.join(dist, "chrome.html")),
  cp(path.join(root, "src/chrome.css"), path.join(dist, "chrome.css")),
  cp(path.join(root, "src/start.html"), path.join(dist, "start.html")),
  cp(path.join(root, "src/pdf.html"), path.join(dist, "pdf.html")),
  cp(path.join(root, "src/pdf.css"), path.join(dist, "pdf.css")),
]);
