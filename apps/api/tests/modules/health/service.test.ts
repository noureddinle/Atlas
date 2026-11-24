import { createDatabase } from "@atlas/db";
import type { HealthCheck } from "@atlas/infra";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHealthService } from "../../../src/modules/health/index.js";

const db = createDatabase({
  DATABASE_URL: "postgresql://synthetic@127.0.0.1:1/unused",
});
const databaseCheck = vi.spyOn(db.getExecutor(), "executeQuery");
const queueCheck = vi.fn<HealthCheck["check"]>();
const state = { acceptingWork: false };
const service = createHealthService({
  db,
  state,
  jobs: {
    healthCheck: () => ({ name: "job-queue", critical: true, check: queueCheck }),
  },
});

beforeEach(() => {
  vi.resetAllMocks();
  state.acceptingWork = true;
  databaseCheck.mockResolvedValue({ rows: [] });
  queueCheck.mockResolvedValue(undefined);
});
afterEach(() => vi.useRealTimers());
afterAll(async () => {
  vi.restoreAllMocks();
  await db.destroy();
});

describe("API readiness service", () => {
  it("reports unavailable during startup without probing dependencies", async () => {
    state.acceptingWork = false;
    expect(await service.isReady()).toBe(false);
    expect(databaseCheck).not.toHaveBeenCalled();
    expect(queueCheck).not.toHaveBeenCalled();
  });

  it("reports ready when the database and queue are healthy", async () => {
    expect(await service.isReady()).toBe(true);
    expect(databaseCheck).toHaveBeenCalledTimes(1);
    expect(queueCheck).toHaveBeenCalledTimes(1);
  });

  it.each(["database", "queue"] as const)(
    "reports a %s failure and recovers on the next probe",
    async (dependency) => {
      const error = new Error("Dependency unavailable");
      if (dependency === "database") databaseCheck.mockRejectedValueOnce(error);
      else queueCheck.mockRejectedValueOnce(error);
      expect(await service.isReady()).toBe(false);
      expect(await service.isReady()).toBe(true);
      expect(databaseCheck).toHaveBeenCalledTimes(2);
      expect(queueCheck).toHaveBeenCalledTimes(2);
    },
  );

  it.each(["database", "queue"] as const)(
    "bounds the wait for an unresponsive %s and clears its deadline",
    async (dependency) => {
      vi.useFakeTimers();
      const hang = () => new Promise<never>(() => {});
      if (dependency === "database") databaseCheck.mockImplementationOnce(hang);
      else queueCheck.mockImplementationOnce(hang);
      const result = service.isReady();
      await vi.advanceTimersByTimeAsync(2_000);
      expect(await result).toBe(false);
      expect(vi.getTimerCount()).toBe(0);
      if (dependency === "queue") expect(queueCheck.mock.calls[0]?.[0].aborted).toBe(true);
    },
  );

  it("does not report readiness when shutdown begins during a database probe", async () => {
    let finish = () => {};
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    databaseCheck.mockImplementationOnce(async () => {
      await pending;
      return { rows: [] };
    });
    const result = service.isReady();
    state.acceptingWork = false;
    finish();
    expect(await result).toBe(false);
  });

  it("does not report readiness when shutdown begins during a queue probe", async () => {
    let finish = () => {};
    queueCheck.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const result = service.isReady();
    state.acceptingWork = false;
    finish();
    expect(await result).toBe(false);
  });

  it("stops probing dependencies after draining starts", async () => {
    expect(await service.isReady()).toBe(true);
    state.acceptingWork = false;
    expect(await service.isReady()).toBe(false);
    expect(databaseCheck).toHaveBeenCalledTimes(1);
    expect(queueCheck).toHaveBeenCalledTimes(1);
  });

  it("runs dependency probes in parallel within one deadline", async () => {
    vi.useFakeTimers();
    const pause = () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 1_000);
      });
    databaseCheck.mockImplementationOnce(async () => {
      await pause();
      return { rows: [] };
    });
    queueCheck.mockImplementationOnce(pause);
    const result = service.isReady();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await result).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
