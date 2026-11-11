import type { Redis } from "ioredis";
import { describe, expect, it, vi } from "vitest";
import { closeRedis, connectRedis } from "../../src/redis/client.js";

describe("explicit Redis connection management", () => {
  it("stops reconnects when connecting fails and preserves the error", async () => {
    const failure = new Error("synthetic-connect-failure");
    const client = {
      status: "wait",
      connect: vi.fn().mockRejectedValue(failure),
      disconnect: vi.fn(),
    };
    await expect(connectRedis(client as unknown as Redis)).rejects.toBe(failure);
    expect(client.disconnect).toHaveBeenCalledOnce();
  });

  it("does not reconnect a ready client", async () => {
    const client = { status: "ready", connect: vi.fn() };
    await connectRedis(client as unknown as Redis);
    expect(client.connect).not.toHaveBeenCalled();
  });

  it("disconnects if graceful close stalls", async () => {
    const client = {
      status: "ready",
      quit: vi.fn(() => new Promise<void>(() => {})),
      disconnect: vi.fn(),
    };
    await closeRedis(client as unknown as Redis, 10);
    expect(client.disconnect).toHaveBeenCalledOnce();
  });

  it("disconnects when QUIT fails", async () => {
    const client = {
      status: "ready",
      quit: vi.fn().mockRejectedValue(new Error("closed")),
      disconnect: vi.fn(),
    };
    await closeRedis(client as unknown as Redis);
    expect(client.disconnect).toHaveBeenCalledOnce();
  });
});
