import { getConfig } from "@atlas/config";
import { buildApp } from "./app/index.js";
import { configureSimulatorIntegrations } from "./bootstrap/index.js";

const config = getConfig();
// Partner integrations stay unset unless the local simulator is explicitly selected.
const configureIntegrations = configureSimulatorIntegrations(config);
const app = await buildApp(
  configureIntegrations
    ? {
        config: { ...config, EMAIL_FROM: "Atlas <noreply@simulator.atlas.invalid>" },
        configureIntegrations,
      }
    : { config },
);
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
  await app.listen({ host: configureIntegrations ? "127.0.0.1" : "0.0.0.0", port: config.PORT });
} catch {
  app.log.fatal("API failed to start");
  await shutdown();
  process.exitCode = 1;
}
