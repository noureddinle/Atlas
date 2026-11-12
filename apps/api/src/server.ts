import { getConfig } from "@software/config";
import { buildApp } from "./app/index.js";

const config = getConfig();
const app = await buildApp({ config });
let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  await app.close();
}
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void shutdown().catch(() => {
      process.exitCode = 1;
    });
  });
}
try {
  await app.listen({ host: "0.0.0.0", port: config.PORT });
} catch {
  app.log.fatal("API failed to start");
  await shutdown();
  process.exitCode = 1;
}
