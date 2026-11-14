import { randomUUID } from "node:crypto";
import { createServer, type Socket } from "node:net";
import { Client } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from "vitest";
import { ResourceChangeHub } from "../../src/notifications/hub.js";
import {
  PostgresResourceChangeListener,
  RESOURCE_CHANGE_CHANNEL,
} from "../../src/notifications/postgres.js";
import type { Logger } from "../../src/shared/logger.js";
import { sleep } from "../../src/shared/time.js";

// Opt-in: CREATEDB is required. Only this fixture's unique child database is changed.
const adminUrl = process.env.INFRA_TEST_ADMIN_DATABASE_URL;
describe.skipIf(!adminUrl)("PostgreSQL resource notification listener", () => {
  const name = `notification_listener_${randomUUID().replaceAll("-", "")}`;
  const admin = new Client({ connectionString: adminUrl, connectionTimeoutMillis: 2000 });
  const url = new URL(adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres");
  url.pathname = `/${name}`;
  const publisher = new Client({ connectionString: url.href, connectionTimeoutMillis: 2000 });
  const target = {
    resource: "payment" as const,
    merchantId: randomUUID(),
    mode: "test" as const,
    resourceId: randomUUID(),
  };
  const message = { ...target, version: 1 };
  let created = false;
  let hub: ResourceChangeHub;
  let listener: PostgresResourceChangeListener;
  let notify: MockInstance<ResourceChangeHub["notify"]>;
  let wakes: MockInstance<ResourceChangeHub["wakeAll"]>;
  let logs: unknown[];

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}" WITH TEMPLATE template0`);
    created = true;
    await publisher.connect();
  });

  beforeEach(async () => {
    hub = new ResourceChangeHub();
    notify = vi.spyOn(hub, "notify");
    wakes = vi.spyOn(hub, "wakeAll");
    logs = [];
    const record = (fields: Record<string, unknown>, message: string) => {
      logs.push({ fields, message });
    };
    const logger: Logger = { debug: record, info: record, warn: record, error: record };
    listener = new PostgresResourceChangeListener({ connectionString: url.href, hub, logger });
    listener.start();
    await vi.waitFor(() => expect(listener.connected).toBe(true), { timeout: 1000 });
    expect(wakes).toHaveBeenCalledTimes(1);
  });

  afterEach(async () => {
    try {
      await publisher.query("ROLLBACK");
    } finally {
      try {
        await listener?.close();
      } finally {
        hub?.close();
      }
    }
  });

  afterAll(async () => {
    try {
      await publisher.end();
    } finally {
      try {
        if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
      } finally {
        await admin.end();
      }
    }
  });

  const publish = (payload: string, channel = RESOURCE_CHANGE_CHANNEL) =>
    publisher.query("SELECT pg_notify($1, $2)", [channel, payload]);

  it("delivers committed notifications and wakes a matching subscription", async () => {
    const subscription = hub.subscribe(target);
    let refreshed = false;
    const waiting = subscription
      .wait({ signal: new AbortController().signal, timeoutMs: 10_000 })
      .then(() => {
        refreshed = true;
      });
    await publisher.query("BEGIN");
    await publish(JSON.stringify(message));
    await sleep(25);
    expect(notify).not.toHaveBeenCalled();
    expect(refreshed).toBe(false);
    await publisher.query("COMMIT");
    await vi.waitFor(() => expect(notify).toHaveBeenCalledWith(target));
    expect(refreshed).toBe(true);
    await waiting;
    subscription.close();
  });

  it("does not deliver rolled-back changes before a later committed marker", async () => {
    const discarded = { ...message, resourceId: randomUUID() };
    await publisher.query("BEGIN");
    await publish(JSON.stringify(discarded));
    await publisher.query("ROLLBACK");
    await publish(JSON.stringify(message));
    await vi.waitFor(() => expect(notify).toHaveBeenCalledWith(target));
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("ignores malformed, oversized, unversioned and data-bearing hints without logging their contents", async () => {
    await publisher.query("BEGIN");
    for (const payload of [
      "synthetic-private-marker",
      JSON.stringify({ ...message, version: 2 }),
      JSON.stringify({ ...target }),
      JSON.stringify({ ...message, token: "synthetic-private-marker" }),
      `${" ".repeat(1025)}${JSON.stringify(message)}`,
    ])
      await publish(payload);
    await publish(JSON.stringify(message), "other_resource_channel");
    await publish(JSON.stringify(message));
    await publisher.query("COMMIT");
    await vi.waitFor(() => expect(notify).toHaveBeenCalledWith(target));
    expect(notify).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logs)).not.toContain("synthetic-private-marker");
  });

  it("reconnects after backend termination and wakes existing subscriptions to reconcile missed changes", async () => {
    const subscription = hub.subscribe(target);
    let refreshed = false;
    const waiting = subscription
      .wait({ signal: new AbortController().signal, timeoutMs: 10_000 })
      .then(() => {
        refreshed = true;
      });
    const result = await publisher.query<{ pid: number }>(
      "SELECT pid FROM pg_stat_activity WHERE datname = current_database() AND application_name = 'software-resource-notifications'",
    );
    expect(result.rows).toHaveLength(1);
    await publisher.query("SELECT pg_terminate_backend($1)", [result.rows[0]?.pid]);
    await vi.waitFor(() => expect(wakes).toHaveBeenCalledTimes(2), { timeout: 2000 });
    expect(listener.connected).toBe(true);
    expect(refreshed).toBe(true);
    await waiting;
    await publish(JSON.stringify(message));
    await vi.waitFor(() => expect(notify).toHaveBeenCalledWith(target));
    expect(JSON.stringify(logs)).not.toContain(url.href);
    expect(JSON.stringify(logs)).not.toContain(
      "terminating connection due to administrator command",
    );
    subscription.close();
  });

  it("starts once and closes its dedicated connection without closing the shared hub", async () => {
    listener.start();
    listener.start();
    const before = await publisher.query(
      "SELECT pid FROM pg_stat_activity WHERE datname = current_database() AND application_name = 'software-resource-notifications'",
    );
    expect(before.rows).toHaveLength(1);
    await listener.close();
    await listener.close();
    expect(listener.connected).toBe(false);
    expect(() => listener.start()).toThrow("listener is closed");
    const subscription = hub.subscribe(target);
    subscription.close();
    await vi.waitFor(async () => {
      const after = await publisher.query(
        "SELECT pid FROM pg_stat_activity WHERE datname = current_database() AND application_name = 'software-resource-notifications'",
      );
      expect(after.rows).toHaveLength(0);
    });
  });

  it("interrupts a stalled handshake promptly on close", async () => {
    const sockets = new Set<Socket>();
    const server = createServer((socket) => {
      sockets.add(socket);
      socket.on("error", () => {});
      socket.resume();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing test TCP address");
    const stalled = new PostgresResourceChangeListener({
      connectionString: `postgresql://synthetic@127.0.0.1:${address.port}/unused`,
      hub,
    });
    try {
      const accepted = new Promise<void>((resolve) => server.once("connection", () => resolve()));
      stalled.start();
      await accepted;
      expect(stalled.connected).toBe(false);
      const started = performance.now();
      await stalled.close();
      expect(performance.now() - started).toBeLessThan(1000);
    } finally {
      await stalled.close();
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });
});
