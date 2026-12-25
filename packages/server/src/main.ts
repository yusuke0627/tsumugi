import { resolveConfig } from "./config.js";
import { TsumugiStore } from "./db.js";
import { createTsumugiServer } from "./http.js";

const config = resolveConfig();
const store = new TsumugiStore(config.dbPath);
const server = createTsumugiServer(store);

server.listen(config.port, config.host, () => {
  console.log(`tsumugi server listening on http://${config.host}:${config.port}`);
});
