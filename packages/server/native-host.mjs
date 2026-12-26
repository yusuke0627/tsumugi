#!/usr/bin/env node
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const mainJs = path.join(root, "packages/server/dist/main.js");
const origin = "http://127.0.0.1:17321";

const message = await readMessage();
if (message?.type !== "ensure-running") {
  writeMessage({ ok: false, error: "unsupported message" });
  process.exit(0);
}

writeMessage(await ensureRunning());
process.exit(0);

async function ensureRunning() {
  if (await ping()) return { ok: true, alreadyRunning: true };
  if (!fs.existsSync(mainJs)) {
    return { ok: false, error: "server build missing; run npm run build" };
  }

  const child = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", mainJs], {
    cwd: root,
    detached: true,
    stdio: "ignore",
    env: process.env,
  });
  child.unref();

  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    if (await ping()) return { ok: true, alreadyRunning: false };
    await sleep(150);
  }
  return { ok: false, error: "server did not become healthy" };
}

async function ping() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 400);
  try {
    const response = await fetch(`${origin}/health`, { signal: controller.signal });
    if (!response.ok) return false;
    const body = await response.json();
    return body?.ok === true && body?.service === "tsumugi";
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readMessage() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let needed = 4;
    let readingHeader = true;

    const onData = (chunk) => {
      chunks.push(chunk);
      let buffer = Buffer.concat(chunks);
      chunks.length = 0;

      if (readingHeader) {
        if (buffer.length < 4) {
          chunks.push(buffer);
          return;
        }
        needed = buffer.readUInt32LE(0);
        readingHeader = false;
        buffer = buffer.subarray(4);
      }

      if (buffer.length < needed) {
        chunks.push(buffer);
        return;
      }

      process.stdin.off("data", onData);
      process.stdin.pause();
      try {
        resolve(JSON.parse(buffer.subarray(0, needed).toString("utf8")));
      } catch (error) {
        reject(error);
      }
    };

    process.stdin.on("data", onData);
    process.stdin.on("error", reject);
    process.stdin.resume();
  });
}

function writeMessage(payload) {
  const json = Buffer.from(JSON.stringify(payload), "utf8");
  const header = Buffer.alloc(4);
  header.writeUInt32LE(json.length, 0);
  process.stdout.write(header);
  process.stdout.write(json);
}
