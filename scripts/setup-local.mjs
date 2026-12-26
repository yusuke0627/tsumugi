#!/usr/bin/env node
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NATIVE_HOST_NAME = "dev.tsumugi.server";
const EXTENSION_ID = "ijbpobkniobcljgkmpekkhcfdfdmijga";
const LABEL = "dev.tsumugi.server";
const NODE = process.execPath;
const MAIN_JS = path.join(ROOT, "packages/server/dist/main.js");
const NATIVE_HOST_JS = path.join(ROOT, "packages/server/native-host.mjs");
const HOME = os.homedir();
const DATA_DIR = path.join(HOME, ".tsumugi");
const WRAPPER = path.join(DATA_DIR, "native-host");
const LAUNCH_AGENT = path.join(HOME, "Library/LaunchAgents", `${LABEL}.plist`);

if (!fs.existsSync(MAIN_JS)) {
  console.error("packages/server/dist/main.js がありません。先に npm run build を実行してください。");
  process.exit(1);
}

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(path.dirname(LAUNCH_AGENT), { recursive: true });

fs.writeFileSync(
  WRAPPER,
  `#!/bin/sh\nexec ${shellQuote(NODE)} ${shellQuote(NATIVE_HOST_JS)}\n`,
  { mode: 0o755 },
);
fs.chmodSync(WRAPPER, 0o755);

const hostManifest = {
  name: NATIVE_HOST_NAME,
  description: "Starts the tsumugi local learning server",
  path: WRAPPER,
  type: "stdio",
  allowed_origins: [`chrome-extension://${EXTENSION_ID}/`],
};

const hostDirs = [
  path.join(HOME, "Library/Application Support/Google/Chrome/NativeMessagingHosts"),
  path.join(HOME, "Library/Application Support/Chromium/NativeMessagingHosts"),
  path.join(HOME, "Library/Application Support/BraveSoftware/Brave-Browser/NativeMessagingHosts"),
];

for (const dir of hostDirs) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${NATIVE_HOST_NAME}.json`), `${JSON.stringify(hostManifest, null, 2)}\n`);
}

const nodeDir = path.dirname(NODE);
const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${xmlEscape(NODE)}</string>
    <string>--disable-warning=ExperimentalWarning</string>
    <string>${xmlEscape(MAIN_JS)}</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${xmlEscape(ROOT)}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>HOME</key>
    <string>${xmlEscape(HOME)}</string>
    <key>PATH</key>
    <string>${xmlEscape(`${nodeDir}:/usr/bin:/bin`)}</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>StandardOutPath</key>
  <string>${xmlEscape(path.join(DATA_DIR, "server.log"))}</string>
  <key>StandardErrorPath</key>
  <string>${xmlEscape(path.join(DATA_DIR, "server.err.log"))}</string>
</dict>
</plist>
`;
fs.writeFileSync(LAUNCH_AGENT, plist);

const uid = process.getuid?.() ?? os.userInfo().uid;
const domain = `gui/${uid}/${LABEL}`;
await run("launchctl", ["bootout", domain]).catch(() => undefined);
await run("launchctl", ["bootstrap", `gui/${uid}`, LAUNCH_AGENT]);
await run("launchctl", ["enable", domain]);
await run("launchctl", ["kickstart", "-k", domain]);

const healthy = await waitForHealth();
if (!healthy) {
  console.error("LaunchAgent は入れましたが、http://127.0.0.1:17321/health にまだ届きません。");
  process.exit(1);
}

console.log("tsumugi local setup is ready.");
console.log(`server: http://127.0.0.1:17321`);
console.log(`native host: ${NATIVE_HOST_NAME}`);
console.log("Chrome で拡張を再読み込みしてください。manifest に key を足したので、初回は拡張の読み込み直しが必要です。");

function shellQuote(value) {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

function xmlEscape(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(" ")} exited ${code}`));
    });
  });
}

async function waitForHealth() {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch("http://127.0.0.1:17321/health");
      const body = await response.json();
      if (response.ok && body?.ok === true) return true;
    } catch {
      // Keep waiting for LaunchAgent.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return false;
}
