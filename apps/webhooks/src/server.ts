import { getWebhooksConfig } from "@atlas/config";
import { buildApp } from "./app/index.js";

const config = getWebhooksConfig();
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
} catch (error) {
  app.log.fatal({ err: error }, "Webhooks service failed to start");
  await shutdown();
  process.exitCode = 1;
}
