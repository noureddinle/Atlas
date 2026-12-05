import type { WebhooksConfig } from "@atlas/config";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp, type WebhooksApp } from "../../src/app/index.js";
import { pushBody } from "../support/events.js";

// Nothing listens on port 1: every database connection is refused at once.
const base = {
  DATABASE_URL: "postgresql://atlas:atlas@127.0.0.1:1/atlas",
  PORT: 3001,
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
} as const;

const apps: WebhooksApp[] = [];

async function start(config: WebhooksConfig) {
  const app = await buildApp({ config, logger: false });
  apps.push(app);
  return app;
}

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe("webhooks app", () => {
  it("requires a Google token when push authentication is on", async () => {
    const app = await start({
      ...base,
      PUBSUB_PUSH_AUTH: "oidc",
      PUBSUB_PUSH_AUDIENCE: "https://webhooks.atlas.example/pubsub/events",
      PUBSUB_PUSH_SERVICE_ACCOUNT: "push@atlas-dev.iam.gserviceaccount.com",
    });
    const response = await app.inject({
      method: "POST",
      url: "/pubsub/events",
      payload: pushBody(),
    });

    expect(response.statusCode).toBe(401);
  });

  it("nacks without any detail when the database is down", async () => {
    const app = await start({ ...base, PUBSUB_PUSH_AUTH: "none" });
    const response = await app.inject({
      method: "POST",
      url: "/pubsub/events",
      payload: pushBody(),
    });

    expect(response.statusCode).toBe(500);
    expect(response.body).toBe("");
  });
});
