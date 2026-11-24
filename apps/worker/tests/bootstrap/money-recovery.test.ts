import type { Config } from "@atlas/config";
import type { FieldEncryptor } from "@atlas/crypto";
import type { DatabaseClient } from "@atlas/db";
import {
  type JobQueue,
  noopLogger,
  processPaymentJob,
  processPayoutJob,
  processRefundJob,
  recoverPaymentsJob,
  recoverPayoutsJob,
  recoverRefundsJob,
} from "@atlas/infra";
import { describe, expect, it, vi } from "vitest";
import { createWorkerModules, recoveryJobs } from "../../src/bootstrap/index.js";
import type { WorkerProcessingOptions } from "../../src/bootstrap/types.js";
import { moneyProcessingOptions } from "../support/money.js";

const configured = moneyProcessingOptions();
const workflows = [
  {
    name: "payments",
    processing: { payments: configured.payments },
    work: processPaymentJob,
    recovery: recoverPaymentsJob,
  },
  {
    name: "payouts",
    processing: { payouts: configured.payouts },
    work: processPayoutJob,
    recovery: recoverPayoutsJob,
  },
  {
    name: "refunds",
    processing: { refunds: configured.refunds },
    work: processRefundJob,
    recovery: recoverRefundsJob,
  },
];

function modules(processing: WorkerProcessingOptions) {
  return createWorkerModules({
    runtime: {
      db: {} as DatabaseClient,
      encryption: {} as FieldEncryptor,
      logger: noopLogger,
      config: {
        AI_SERVICE_URL: "http://localhost:8000",
        AI_SERVICE_SECRET: "synthetic-recovery-internal-secret",
        CHAT_TOOL_SIGNING_KEY: "c".repeat(64),
      } as Config,
    },
    transport: { send: vi.fn() },
    processing,
  });
}

describe.each(workflows)("$name recovery worker registration", ({ processing, work, recovery }) => {
  it("omits both consumers when the provider adapters are absent", () => {
    const names = modules({}).jobs.map((job) => job.name);
    expect(names).not.toContain(work.name);
    expect(names).not.toContain(recovery.name);
    expect(recoveryJobs.map((job) => job.name)).not.toContain(recovery.name);
  });

  it("registers processing and recovery exactly once when configured", async () => {
    const configuredModules = modules(processing);
    const consume = vi.fn(async (_job: unknown) => {});
    await configuredModules.register(
      { work: consume } as unknown as JobQueue,
      new AbortController().signal,
    );
    const names = configuredModules.jobs.map((job) => job.name);
    expect(names.filter((name) => name === work.name)).toHaveLength(1);
    expect(names.filter((name) => name === recovery.name)).toHaveLength(1);
    expect(consume.mock.calls.filter(([job]) => job === work)).toHaveLength(1);
    expect(consume.mock.calls.filter(([job]) => job === recovery)).toHaveLength(1);
  });

  it("does not register consumers after shutdown", async () => {
    const controller = new AbortController();
    controller.abort();
    const consume = vi.fn();
    await expect(
      modules(processing).register({ work: consume } as unknown as JobQueue, controller.signal),
    ).rejects.toThrow();
    expect(consume).not.toHaveBeenCalled();
  });
});

it("registers all configured money workflows without duplicate queue definitions", () => {
  const names = modules(configured).jobs.map((job) => job.name);
  expect(new Set(names).size).toBe(names.length);
  for (const { work, recovery } of workflows) {
    expect(names).toContain(work.name);
    expect(names).toContain(recovery.name);
  }
});
