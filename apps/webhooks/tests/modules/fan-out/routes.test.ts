import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fanOutRoutes } from "../../../src/modules/fan-out/routes.js";
import type { FanOutOutcome } from "../../../src/modules/fan-out/service.js";
import { event, merchantId, pushBody } from "../../support/events.js";

const apps: ReturnType<typeof Fastify>[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

function setup({
  authenticated = true,
  outcome = { status: "published", deliveriesCreated: 2n } as FanOutOutcome | Error,
} = {}) {
  const authenticate = vi.fn(async () => authenticated);
  const fanOut = vi.fn(async () => {
    if (outcome instanceof Error) throw outcome;
    return outcome;
  });
  const app = Fastify();
  apps.push(app);
  app.register(fanOutRoutes, { authenticator: { authenticate }, service: { fanOut } });

  const post = (payload: unknown = pushBody()) =>
    app.inject({
      method: "POST",
      url: "/pubsub/events",
      headers: { authorization: "Bearer header.payload.signature" },
      payload: payload as object,
    });

  return { authenticate, fanOut, post };
}

describe("Pub/Sub push endpoint", () => {
  it("fans the event out and acks", async () => {
    const t = setup();
    const response = await t.post();

    expect(response.statusCode).toBe(204);
    expect(t.authenticate).toHaveBeenCalledWith("Bearer header.payload.signature");
    expect(t.fanOut).toHaveBeenCalledWith(expect.objectContaining({ id: event.id, merchantId }));
  });

  it("acks a duplicate delivery", async () => {
    const t = setup({ outcome: { status: "already_published" } });

    expect((await t.post()).statusCode).toBe(204);
  });

  it("rejects an unauthenticated caller before reading the body", async () => {
    const t = setup({ authenticated: false });

    expect((await t.post()).statusCode).toBe(401);
    expect(t.fanOut).not.toHaveBeenCalled();
  });

  it("nacks a malformed message so it can reach the dead-letter topic", async () => {
    const t = setup();

    expect((await t.post({ message: { data: "%%" } })).statusCode).toBe(400);
    expect(t.fanOut).not.toHaveBeenCalled();
  });

  it("nacks an event this database does not hold", async () => {
    const t = setup({ outcome: { status: "unknown_event" } });

    expect((await t.post()).statusCode).toBe(404);
  });

  it("nacks when the database fails, so Pub/Sub retries", async () => {
    const t = setup({ outcome: new Error("connection refused") });

    expect((await t.post()).statusCode).toBe(500);
  });

  it("refuses bodies larger than any event", async () => {
    const t = setup();
    const response = await t.post({ padding: "x".repeat(300 * 1024) });

    expect(response.statusCode).toBe(413);
    expect(t.fanOut).not.toHaveBeenCalled();
  });
});
