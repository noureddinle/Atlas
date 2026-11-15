import { randomUUID } from "node:crypto";
import { createServer, type Socket } from "node:net";
import { ResourceChangeNotificationSchema } from "@software/contract";
import { FieldEncryptor, LocalKeyProvider } from "@software/crypto";
import type { Redis } from "ioredis";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAssistantProgressEncryption } from "../../src/assistant/progress/encrypt.js";
import { createAssistantProgressStore } from "../../src/assistant/progress/store.js";
import { resourceChangeRedisChannel } from "../../src/notifications/channel.js";
import { ResourceChangeHub } from "../../src/notifications/hub.js";
import { RedisResourceChangeListener } from "../../src/notifications/redis.js";
import { createRedisClient } from "../../src/redis/client.js";

const url = process.env.INFRA_TEST_REDIS_URL;
describe.skipIf(!url)("Redis resource notifications and encrypted assistant progress", () => {
  const prefix = `notifications:${randomUUID()}:`;
  const target = {
    resource: "assistant_job" as const,
    merchantId: randomUUID(),
    mode: "test" as const,
    resourceId: randomUUID(),
  };
  const binding = {
    merchantId: target.merchantId,
    mode: target.mode,
    assistantJobId: target.resourceId,
    userId: randomUUID(),
    sessionId: randomUUID(),
    attempt: 1,
  };
  const event = {
    type: "assistant.job.progress" as const,
    data: {
      assistantJobId: target.resourceId,
      attempt: 1,
      sequence: 1,
      text: "Private provisional answer",
    },
  };
  const encryption = new FieldEncryptor({
    keyProvider: new LocalKeyProvider({
      keys: { test: Buffer.alloc(32, 7) },
      currentKeyId: "test",
    }),
    dataKeyCache: false,
  });
  let writer: Redis;
  let control: Redis;
  let client: Redis;
  let hub: ResourceChangeHub;
  let listener: RedisResourceChangeListener;
  let messages: string[];
  let name: string;

  beforeAll(async () => {
    writer = await createRedisClient({ url: url as string, keyPrefix: prefix });
    control = await createRedisClient({ url: url as string });
    await Promise.all([writer.connect(), control.connect()]);
  });
  beforeEach(async () => {
    name = `notification-test-${randomUUID()}`;
    client = await createRedisClient({
      url: url as string,
      keyPrefix: prefix,
      connectionName: name,
      connectTimeoutMs: 500,
      commandTimeoutMs: 500,
      maxRetriesPerRequest: 0,
    });
    hub = new ResourceChangeHub();
    messages = [];
    client.on("message", (_channel, payload) => messages.push(payload));
    listener = new RedisResourceChangeListener({ client, hub });
    listener.start();
    await vi.waitFor(() => expect(listener.connected).toBe(true));
  });
  afterEach(async () => {
    await listener?.close();
    hub?.close();
  });
  afterAll(async () => {
    try {
      const keys = await control.keys(`${prefix}*`);
      if (keys.length) await control.del(...keys);
    } finally {
      writer?.disconnect();
      control?.disconnect();
      encryption.clearCache();
    }
  });
  const store = () =>
    createAssistantProgressStore({
      client: writer,
      encryption: createAssistantProgressEncryption(encryption),
    });

  it("publishes only IDs after storing decryptable progress and rejects duplicate/stale sequences", async () => {
    const subscription = hub.subscribe(target);
    const waiting = subscription.wait({ signal: new AbortController().signal, timeoutMs: 2_000 });
    try {
      expect(await store().write(binding, event)).toBe(true);
      await waiting;
      expect(await store().read(binding)).toEqual(event);
      await vi.waitFor(() => expect(messages).toHaveLength(1));
      expect(ResourceChangeNotificationSchema.parse(JSON.parse(messages[0] ?? ""))).toEqual({
        version: 1,
        ...target,
      });
      expect(messages[0]).not.toContain(event.data.text);
      expect(messages[0]).not.toContain(binding.userId);
      expect(await store().write(binding, event)).toBe(false);
      expect(await store().write(binding, { ...event, data: { ...event.data, sequence: 0 } })).toBe(
        false,
      );
      // A subsequent publish is an ordered barrier for the rejected writes above.
      await control.publish(
        resourceChangeRedisChannel(client.options),
        JSON.stringify({ version: 1, ...target }),
      );
      await vi.waitFor(() => expect(messages).toHaveLength(2));
      expect(await store().read(binding)).toEqual(event);
      const keys = await control.keys(`${prefix}*`);
      const values = await Promise.all(keys.map((key) => control.hget(key, "ciphertext")));
      expect(JSON.stringify(values)).not.toContain(event.data.text);
    } finally {
      subscription.close();
    }
  });

  it("ignores malformed, private and unscoped payloads", async () => {
    const notify = vi.spyOn(hub, "notify");
    const channel = resourceChangeRedisChannel(client.options);
    for (const payload of [
      "invalid",
      "x".repeat(1025),
      JSON.stringify({ ...target, version: 2 }),
      JSON.stringify({ ...target, version: 1, text: "private" }),
    ])
      await control.publish(channel, payload);
    await control.publish(`${channel}:other`, JSON.stringify({ ...target, version: 1 }));
    await control.publish(
      resourceChangeRedisChannel({ ...client.options, db: (client.options.db ?? 0) + 1 }),
      JSON.stringify({ ...target, version: 1 }),
    );
    await control.publish(channel, JSON.stringify({ ...target, version: 1 }));
    await vi.waitFor(() => expect(notify).toHaveBeenCalledExactlyOnceWith(target));
  });

  it("reconnects and wakes existing subscribers to reconcile missed progress", async () => {
    const wakes = vi.spyOn(hub, "wakeAll");
    const clients = String(await control.client("LIST")).split("\n");
    const line = clients.find((line) => line.includes(`name=${name} `));
    const id = line?.match(/(?:^| )id=(\d+)/)?.[1];
    expect(id).toBeDefined();
    await control.call("CLIENT", "KILL", "ID", id as string);
    await vi.waitFor(() => expect(listener.connected).toBe(false));
    const subscription = hub.subscribe(target);
    try {
      const next = subscription.wait({ signal: new AbortController().signal, timeoutMs: 2_000 });
      expect(await store().write(binding, { ...event, data: { ...event.data, sequence: 2 } })).toBe(
        true,
      );
      await vi.waitFor(() => expect(listener.connected).toBe(true), { timeout: 3_000 });
      await next;
      expect(wakes).toHaveBeenCalled();
      expect(await store().read(binding)).toMatchObject({ data: { sequence: 2 } });
    } finally {
      subscription.close();
    }
  });

  it("starts once and disconnects promptly on repeated close", async () => {
    listener.start();
    await listener.close();
    await listener.close();
    expect(listener.connected).toBe(false);
    expect(() => listener.start()).toThrow();
  });

  it("interrupts an unfinished connection handshake during shutdown", async () => {
    const sockets = new Set<Socket>();
    const server = createServer((socket) => {
      sockets.add(socket);
      socket.once("close", () => sockets.delete(socket));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing handshake fixture port");
    const stalled = await createRedisClient({
      url: `redis://127.0.0.1:${address.port}`,
      connectTimeoutMs: 5_000,
      commandTimeoutMs: 5_000,
    });
    const pending = new RedisResourceChangeListener({ client: stalled, hub });
    try {
      pending.start();
      await vi.waitFor(() => expect(sockets.size).toBe(1));
      await pending.close();
      expect(pending.connected).toBe(false);
    } finally {
      await pending.close();
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
