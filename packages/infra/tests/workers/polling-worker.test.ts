import { describe, expect, it } from "vitest";
import { sleep } from "../../src/shared/time.js";
import { PollingWorker } from "../../src/workers/polling.js";
import { eventually, recordingLogger } from "../support/helpers.js";

describe("PollingWorker", () => {
  it("drains a backlog without waiting while batches come back full", async () => {
    let backlog = 25;
    const worker = new PollingWorker({
      name: "drain",
      batchSize: 10,
      idleDelayMs: 1_000,
      maxIdleDelayMs: 1_000,
      tick: async ({ limit }) => {
        const taken = Math.min(limit, backlog);
        backlog -= taken;
        return taken;
      },
    });
    const started = Date.now();
    await worker.start();
    await eventually(() => backlog === 0, 2_000, 5);
    // 10 + 10 + 5: two full batches back to back, then a partial one; no 1s idle waits in between.
    expect(Date.now() - started).toBeLessThan(500);
    await worker.stop();
    expect(worker.stats.items).toBe(25);
  });

  it("backs off while idle and wake() cuts the wait short", async () => {
    let ticks = 0;
    const worker = new PollingWorker({
      name: "idle",
      idleDelayMs: 50,
      maxIdleDelayMs: 10_000,
      tick: async () => {
        ticks += 1;
        return 0;
      },
    });
    await worker.start();
    await sleep(500);
    // 50, 100, 200, 400… after 500ms only a handful of ticks, not ten.
    expect(ticks).toBeGreaterThanOrEqual(3);
    expect(ticks).toBeLessThanOrEqual(5);
    const before = ticks;
    worker.wake();
    await eventually(() => ticks > before, 500, 5);
    await worker.stop();
  });

  it("logs tick failures, backs off, and recovers", async () => {
    const { logs, logger } = recordingLogger();
    let calls = 0;
    const worker = new PollingWorker({
      name: "flaky",
      errorBaseDelayMs: 10,
      errorMaxDelayMs: 20,
      idleDelayMs: 10,
      maxIdleDelayMs: 10,
      logger,
      tick: async () => {
        calls += 1;
        if (calls <= 2) throw new Error("database unavailable");
        return 0;
      },
    });
    await worker.start();
    await eventually(() => calls >= 4, 2_000, 5);
    await worker.stop();
    expect(worker.stats.failures).toBe(2);
    expect(worker.stats.consecutiveFailures).toBe(0);
    expect(logs.filter((l) => l.msg === "tick failed")).toHaveLength(2);
  });

  it("runs `concurrency` ticks in parallel", async () => {
    let active = 0;
    let peak = 0;
    const worker = new PollingWorker({
      name: "parallel",
      concurrency: 3,
      idleDelayMs: 5,
      maxIdleDelayMs: 5,
      tick: async () => {
        active += 1;
        peak = Math.max(peak, active);
        await sleep(30);
        active -= 1;
        return 0;
      },
    });
    await worker.start();
    await sleep(100);
    await worker.stop();
    expect(peak).toBe(3);
  });

  it("stop() aborts the signal and waits for the in-flight tick", async () => {
    let finished = false;
    let sawAbort = false;
    const worker = new PollingWorker({
      name: "graceful",
      tick: async ({ signal }) => {
        await sleep(100);
        sawAbort = signal.aborted;
        finished = true;
        return 0;
      },
    });
    await worker.start();
    await sleep(10);
    await worker.stop();
    expect(finished).toBe(true);
    expect(sawAbort).toBe(true);
    expect(worker.running).toBe(false);
  });

  it("rejects a tick that returns nonsense", async () => {
    const { logs, logger } = recordingLogger();
    const worker = new PollingWorker({
      name: "bad",
      logger,
      errorBaseDelayMs: 10,
      errorMaxDelayMs: 10,
      tick: async () => -1,
    });
    await worker.start();
    await eventually(() => logs.some((l) => l.msg === "tick failed"), 1_000, 5);
    await worker.stop();
  });

  it("validates options", () => {
    expect(() => new PollingWorker({ name: "x", tick: async () => 0, batchSize: 0 })).toThrow(
      /batchSize/,
    );
    expect(
      () =>
        new PollingWorker({ name: "x", tick: async () => 0, idleDelayMs: 100, maxIdleDelayMs: 10 }),
    ).toThrow(/maxIdleDelayMs/);
  });
});
