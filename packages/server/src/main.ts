import { resolveConfig } from "./config.js";
import { startServer } from "./listen.js";
import { startPhoneTranslateServerIfEnabled } from "./phone-listen.js";

const started = await startServer(resolveConfig());
if (started.alreadyRunning) {
  console.log(`tsumugi server already listening on ${started.origin}`);
} else {
  console.log(`tsumugi server listening on ${started.origin}`);
}

const phone = await startPhoneTranslateServerIfEnabled();
if (phone) {
  console.log(`tsumugi phone translate listening on ${phone.origin}`);
}

if (started.alreadyRunning && !phone) {
  process.exit(0);
}
