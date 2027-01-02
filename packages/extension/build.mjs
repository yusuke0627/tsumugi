import { build } from "esbuild";
import { cp, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(root, "dist");

await mkdir(dist, { recursive: true });

const shared = {
  bundle: true,
  sourcemap: true,
  target: "chrome138",
  alias: {
    "@tsumugi/core": path.resolve(root, "../core/src/index.ts"),
  },
};

await Promise.all([
  build({
    ...shared,
    entryPoints: [path.join(root, "src/background.ts")],
    outfile: path.join(dist, "background.js"),
    format: "esm",
  }),
  build({
    ...shared,
    entryPoints: [path.join(root, "src/content.ts")],
    outfile: path.join(dist, "content.js"),
    format: "iife",
  }),
  build({
    ...shared,
    entryPoints: [path.join(root, "src/popup.ts")],
    outfile: path.join(dist, "popup.js"),
    format: "esm",
  }),
  build({
    ...shared,
    entryPoints: [path.join(root, "src/offscreen.ts")],
    outfile: path.join(dist, "offscreen.js"),
    format: "esm",
  }),
]);

await Promise.all([
  cp(path.join(root, "manifest.json"), path.join(dist, "manifest.json")),
  cp(path.join(root, "src/popup.html"), path.join(dist, "popup.html")),
  cp(path.join(root, "src/popup.css"), path.join(dist, "popup.css")),
  cp(path.join(root, "src/content.css"), path.join(dist, "content.css")),
  cp(path.join(root, "src/offscreen.html"), path.join(dist, "offscreen.html")),
  cp(path.join(root, "icons"), path.join(dist, "icons"), { recursive: true }),
]);
