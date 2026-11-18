import type { Config } from "@software/config";
import type { FieldEncryptor } from "@software/crypto";
import type { DatabaseClient } from "@software/db";
import { type JobQueue, noopLogger, processChatRunJob, recoverChatRunsJob } from "@software/infra";
import { describe, expect, it, vi } from "vitest";
import { createWorkerModules, recoveryJobs } from "../../../src/bootstrap/index.js";

function modules() {
  return createWorkerModules({
    runtime: {
      db: {} as DatabaseClient,
      encryption: {} as FieldEncryptor,
      logger: noopLogger,
      config: {
        AI_SERVICE_URL: "http://localhost:8000",
        AI_SERVICE_SECRET: "synthetic-chat-internal-secret-value",
        CHAT_TOOL_SIGNING_KEY: "c".repeat(64),
      } as Config,
    },
    transport: { send: vi.fn() },
    processing: {},
  });
}

describe("chat worker registration", () => {
  it("registers processing and recovery once and includes periodic recovery", async () => {
    const configured = modules();
    const work = vi.fn(async () => {});
    await configured.register({ work } as unknown as JobQueue, new AbortController().signal);
    const jobs = configured.jobs.map((run) => run.name);
    expect(jobs.filter((name) => name === processChatRunJob.name)).toHaveLength(1);
    expect(jobs.filter((name) => name === recoverChatRunsJob.name)).toHaveLength(1);
    expect(work).toHaveBeenCalledTimes(configured.jobs.length);
    expect(recoveryJobs.filter((run) => run.name === recoverChatRunsJob.name)).toHaveLength(1);
  });
  it("does not register consumers after shutdown", async () => {
    const controller = new AbortController();
    controller.abort();
    const work = vi.fn();
    await expect(
      modules().register({ work } as unknown as JobQueue, controller.signal),
    ).rejects.toThrow();
    expect(work).not.toHaveBeenCalled();
  });
});
