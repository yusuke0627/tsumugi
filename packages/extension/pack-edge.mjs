import { spawnSync } from "node:child_process";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(root, "dist");
const stage = path.join(root, "edge-package", "stage");
const zipPath = path.join(root, "edge-package", "tsumugi-edge.zip");

const ICON_SIZES = ["16", "32", "48", "128"];
const SECRET_PATTERNS = [
  /BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY/,
  /application_default_credentials/,
  /"private_key"\s*:/,
  /AIza[0-9A-Za-z_-]{20,}/,
];

await rm(path.join(root, "edge-package"), { recursive: true, force: true });
await mkdir(stage, { recursive: true });

const entries = await readdir(dist, { withFileTypes: true });
for (const entry of entries) {
  if (entry.name.endsWith(".map")) continue;
  await cp(path.join(dist, entry.name), path.join(stage, entry.name), { recursive: true });
}

const manifestPath = path.join(stage, "manifest.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
delete manifest.key;
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

await assertPackage(stage, manifest);

const zipped = spawnSync("zip", ["-r", "-X", zipPath, "."], {
  cwd: stage,
  encoding: "utf8",
});
if (zipped.status !== 0) {
  throw new Error(zipped.stderr || zipped.stdout || "zip failed");
}

console.log(zipPath);

async function assertPackage(dir, packedManifest) {
  if (packedManifest.key) {
    throw new Error("Edge package manifest must not contain key");
  }
  if (!packedManifest.icons) {
    throw new Error("Edge package manifest must declare icons");
  }
  for (const size of ICON_SIZES) {
    const relative = packedManifest.icons[size];
    if (relative !== `icons/icon${size}.png`) {
      throw new Error(`Edge package icon ${size} is missing`);
    }
    await readFile(path.join(dir, relative));
  }
  await walk(dir, async (filePath) => {
    if (filePath.endsWith(".map")) {
      throw new Error(`Edge package must not include ${path.relative(dir, filePath)}`);
    }
    if (!/\.(?:js|json|html|css|txt|md)$/.test(filePath)) return;
    const text = await readFile(filePath, "utf8");
    for (const pattern of SECRET_PATTERNS) {
      if (pattern.test(text)) {
        throw new Error(`Edge package contains a credential-like string in ${path.relative(dir, filePath)}`);
      }
    }
  });
}

async function walk(dir, visit) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const next = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(next, visit);
    } else {
      await visit(next);
    }
  }
}
