import type { WebhooksConfig } from "@atlas/config";
import { deliverWebhooksJob, publishOutboxJob } from "@atlas/infra";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp, type WebhooksApp } from "../../src/app/index.js";
import { testConfig } from "../support/config.js";
import { pushBody } from "../support/events.js";
import { stubJobQueue } from "../support/queue.js";

const apps: WebhooksApp[] = [];
let queue: ReturnType<typeof stubJobQueue>;

async function start(config: WebhooksConfig = testConfig) {
  const app = await buildApp({ config, logger: false });
  apps.push(app);
  return app;
}

beforeEach(() => {
  queue = stubJobQueue();
});

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
  vi.restoreAllMocks();
});

describe("delivers and sweeps while it runs", () => {
  it("requires a Google token when push authentication is on", async () => {
    const app = await start({
      ...testConfig,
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
    const app = await start();
    const response = await app.inject({
      method: "POST",
      url: "/pubsub/events",
      payload: pushBody(),
    });

    expect(response.statusCode).toBe(500);
    expect(response.body).toBe("");
  });

  it("delivers webhooks while it runs", async () => {
    const app = await start();

    expect(queue.start).toHaveBeenCalledOnce();
    for (const job of [deliverWebhooksJob, publishOutboxJob]) {
      expect(queue.work).toHaveBeenCalledWith(job, expect.any(Function), expect.anything());
    }

    await app.close();

    expect(queue.stop).toHaveBeenCalledOnce();
  });

  it("releases everything when the job queue cannot start", async () => {
    queue.start.mockRejectedValue(new Error("database unavailable"));

    await expect(start()).rejects.toThrow("database unavailable");
    expect(queue.stop).toHaveBeenCalledOnce();
  });
});
