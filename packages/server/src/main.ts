import { resolveConfig } from "./config.js";
import { startServer } from "./listen.js";

const started = await startServer(resolveConfig());
if (started.alreadyRunning) {
  console.log(`tsumugi server already listening on ${started.origin}`);
  process.exit(0);
}

console.log(`tsumugi server listening on ${started.origin}`);
