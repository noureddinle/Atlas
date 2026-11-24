import type { Config } from "@atlas/config";
import type { FieldEncryptor } from "@atlas/crypto";
import type { DatabaseClient } from "@atlas/db";
import { type JobQueue, noopLogger, pruneIdempotencyKeysJob } from "@atlas/infra";
import { describe, expect, it, vi } from "vitest";
import { createWorkerModules, recoveryJobs } from "../../src/bootstrap/index.js";
import type { WorkerProcessingOptions } from "../../src/bootstrap/types.js";
import { moneyProcessingOptions } from "../support/money.js";

function modules(processing: WorkerProcessingOptions = {}) {
  return createWorkerModules({
    runtime: {
      db: {} as DatabaseClient,
      encryption: {} as FieldEncryptor,
      logger: noopLogger,
      config: {
        AI_SERVICE_URL: "http://localhost:8000",
        AI_SERVICE_SECRET: "synthetic-cleanup-internal-secret",
        CHAT_TOOL_SIGNING_KEY: "c".repeat(64),
      } as Config,
    },
    transport: { send: vi.fn() },
    processing,
  });
}

describe("idempotency cleanup registration", () => {
  it.each([
    { name: "without provider adapters", processing: {} },
    { name: "with all money adapters", processing: moneyProcessingOptions() },
  ])("registers cleanup exactly once $name", async ({ processing }) => {
    const configured = modules(processing);
    const work = vi.fn<JobQueue["work"]>().mockResolvedValue("cleanup-consumer");
    await configured.register({ work } as unknown as JobQueue, new AbortController().signal);
    expect(configured.jobs.filter((job) => job.name === pruneIdempotencyKeysJob.name)).toEqual([
      pruneIdempotencyKeysJob,
    ]);
    expect(work.mock.calls.filter(([job]) => job.name === pruneIdempotencyKeysJob.name)).toEqual([
      [pruneIdempotencyKeysJob, expect.any(Function), { concurrency: 1, batchSize: 1 }],
    ]);
  });

  it("includes cleanup exactly once in the periodic job list", () => {
    expect(recoveryJobs.filter((job) => job.name === pruneIdempotencyKeysJob.name)).toEqual([
      pruneIdempotencyKeysJob,
    ]);
  });

  it("does not register a consumer after shutdown", async () => {
    const controller = new AbortController();
    controller.abort();
    const work = vi.fn();
    await expect(
      modules().register({ work } as unknown as JobQueue, controller.signal),
    ).rejects.toThrow();
    expect(work).not.toHaveBeenCalled();
  });
});
