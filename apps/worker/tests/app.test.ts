import { getConfig } from "@atlas/config";
import {
  type EventPublisher,
  JobQueue,
  noopLogger,
  pruneIdempotencyKeysJob,
  recoverPaymentsJob,
  recoverPayoutsJob,
  recoverRefundsJob,
  relayOutboxJob,
} from "@atlas/infra";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createWorkerApp } from "../src/app.js";
import { createWorkerModules, recoveryJobs } from "../src/bootstrap/index.js";
import type { WorkerProcessingOptions } from "../src/bootstrap/types.js";
import { createConfiguredEventPublisher } from "../src/clients/index.js";
import { moneyProcessingOptions } from "./support/money.js";

// Exercise app composition without connecting to PostgreSQL or an email provider.
vi.mock("../src/bootstrap/index.js", async (original) => ({
  ...(await original<typeof import("../src/bootstrap/index.js")>()),
  waitForWorkerDatabase: vi.fn(async () => {}),
  createWorkerModules: vi.fn(() => ({ jobs: [], register: vi.fn(async () => {}) })),
}));

// The SNS publisher is replaced: a real one would reach AWS with the machine's credentials.
vi.mock("../src/clients/index.js", async (original) => {
  const actual = await original<typeof import("../src/clients/index.js")>();
  return {
    ...actual,
    createConfiguredEventPublisher: vi.fn(actual.createConfiguredEventPublisher),
  };
});

const config = getConfig({
  DATABASE_URL: "postgresql://synthetic:synthetic@127.0.0.1:1/software_test",
  AI_SERVICE_URL: "http://localhost:8000",
  AI_SERVICE_SECRET: "synthetic-test-internal-secret-value",
  CHAT_TOOL_SIGNING_KEY: "c".repeat(64),
  BLIND_INDEX_KEY: "d".repeat(64),
  ENCRYPTION_KEY: "a".repeat(64),
  CRYPTO_KEY_PROVIDER: "local",
  API_KEY_PEPPER: "b".repeat(64),
  WEB_ORIGIN: "http://localhost:5173",
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
});

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.restoreAllMocks());

describe("worker email client composition", () => {
  it("passes an injected transport to email registration without requiring Resend credentials", async () => {
    const start = vi.spyOn(JobQueue.prototype, "start").mockResolvedValue();
    const stop = vi.spyOn(JobQueue.prototype, "stop").mockResolvedValue();
    vi.spyOn(JobQueue.prototype, "schedule").mockResolvedValue();
    vi.spyOn(JobQueue.prototype, "send").mockResolvedValue("synthetic-recovery-job");
    const emailTransport = { send: vi.fn(async () => "synthetic-delivery") };
    const app = createWorkerApp({ config, logger: noopLogger, emailTransport });

    try {
      await app.start();
      expect(createWorkerModules).toHaveBeenCalledWith(
        expect.objectContaining({ transport: emailTransport }),
      );
      expect(start).toHaveBeenCalledTimes(1);
      expect(emailTransport.send).not.toHaveBeenCalled();
    } finally {
      await app.stop();
    }
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("requires configured credentials when using the default email transport", () => {
    expect(() => createWorkerApp({ config, logger: noopLogger })).toThrow(
      "RESEND_API_KEY is required for the email worker",
    );
  });
});

describe("worker event relay", () => {
  function stubQueue() {
    vi.spyOn(JobQueue.prototype, "start").mockResolvedValue();
    vi.spyOn(JobQueue.prototype, "send").mockResolvedValue("synthetic-job");
    return {
      stop: vi.spyOn(JobQueue.prototype, "stop").mockResolvedValue(),
      schedule: vi.spyOn(JobQueue.prototype, "schedule").mockResolvedValue(),
    };
  }
  const relays = (schedule: ReturnType<typeof stubQueue>["schedule"]) =>
    schedule.mock.calls.filter(([job]) => job.name === relayOutboxJob.name);
  const publisher = () => ({
    publish: vi.fn<EventPublisher["publish"]>(async () => {}),
    close: vi.fn<EventPublisher["close"]>(async () => {}),
  });

  it("relays the outbox to the configured topic and closes it after the jobs stop", async () => {
    const queue = stubQueue();
    const configured = publisher();
    vi.mocked(createConfiguredEventPublisher).mockReturnValueOnce(configured);
    const app = createWorkerApp({ config, logger: noopLogger, emailTransport: { send: vi.fn() } });

    await app.start();
    expect(relays(queue.schedule)).toHaveLength(1);
    await app.stop();

    expect(configured.close).toHaveBeenCalledOnce();
    expect(Math.max(...queue.stop.mock.invocationCallOrder)).toBeLessThan(
      configured.close.mock.invocationCallOrder[0] ?? 0,
    );
    expect(configured.publish).not.toHaveBeenCalled();
  });

  it("does not relay without a topic", async () => {
    const queue = stubQueue();
    vi.mocked(createConfiguredEventPublisher).mockReturnValueOnce(undefined);
    const app = createWorkerApp({ config, logger: noopLogger, emailTransport: { send: vi.fn() } });

    await app.start();
    await app.stop();

    expect(relays(queue.schedule)).toEqual([]);
  });

  it("leaves an injected publisher to its owner", async () => {
    const queue = stubQueue();
    const injected = publisher();
    const app = createWorkerApp({
      config,
      logger: noopLogger,
      emailTransport: { send: vi.fn() },
      eventPublisher: injected,
    });

    await app.start();
    await app.stop();

    expect(relays(queue.schedule)).toHaveLength(1);
    expect(createConfiguredEventPublisher).not.toHaveBeenCalled();
    expect(injected.close).not.toHaveBeenCalled();
  });
});

type MoneyWorkflow = "payments" | "payouts" | "refunds";
const recovery = {
  payments: recoverPaymentsJob,
  payouts: recoverPayoutsJob,
  refunds: recoverRefundsJob,
};
const combinations: { label: string; enabled: MoneyWorkflow[] }[] = [
  { label: "none", enabled: [] },
  { label: "payments", enabled: ["payments"] },
  { label: "payouts", enabled: ["payouts"] },
  { label: "refunds", enabled: ["refunds"] },
  { label: "payments and payouts", enabled: ["payments", "payouts"] },
  { label: "payments and refunds", enabled: ["payments", "refunds"] },
  { label: "payouts and refunds", enabled: ["payouts", "refunds"] },
  { label: "all", enabled: ["payments", "payouts", "refunds"] },
];

describe("worker recovery scheduling", () => {
  it("schedules cleanup once per minute and enqueues it once at startup without provider adapters", async () => {
    vi.spyOn(JobQueue.prototype, "start").mockResolvedValue();
    vi.spyOn(JobQueue.prototype, "stop").mockResolvedValue();
    const schedule = vi.spyOn(JobQueue.prototype, "schedule").mockResolvedValue();
    const send = vi.spyOn(JobQueue.prototype, "send").mockResolvedValue("cleanup-job");
    const app = createWorkerApp({
      config,
      logger: noopLogger,
      emailTransport: { send: vi.fn() },
    });
    try {
      await Promise.all([app.start(), app.start()]);
      expect(
        schedule.mock.calls.filter(([job]) => job.name === pruneIdempotencyKeysJob.name),
      ).toEqual([
        [
          pruneIdempotencyKeysJob,
          "* * * * *",
          { version: 1 },
          {
            key: "recovery",
            timezone: "UTC",
            catchUpMissed: true,
          },
        ],
      ]);
      expect(send.mock.calls.filter(([job]) => job.name === pruneIdempotencyKeysJob.name)).toEqual([
        [pruneIdempotencyKeysJob, { version: 1 }],
      ]);
    } finally {
      await app.stop();
    }
  });

  it("fails startup and closes the queue if the initial cleanup cannot be enqueued", async () => {
    vi.spyOn(JobQueue.prototype, "start").mockResolvedValue();
    const stop = vi.spyOn(JobQueue.prototype, "stop").mockResolvedValue();
    vi.spyOn(JobQueue.prototype, "schedule").mockResolvedValue();
    vi.spyOn(JobQueue.prototype, "send").mockImplementation(async (job) =>
      job.name === pruneIdempotencyKeysJob.name ? null : "recovery-job",
    );
    const app = createWorkerApp({
      config,
      logger: noopLogger,
      emailTransport: { send: vi.fn() },
    });
    try {
      await expect(app.start()).rejects.toThrow(
        `Failed to schedule initial ${pruneIdempotencyKeysJob.name}`,
      );
      expect(stop).toHaveBeenCalledTimes(1);
    } finally {
      await app.stop();
    }
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it.each(combinations)("schedules only configured providers: $label", async ({ enabled }) => {
    vi.spyOn(JobQueue.prototype, "start").mockResolvedValue();
    vi.spyOn(JobQueue.prototype, "stop").mockResolvedValue();
    const schedule = vi.spyOn(JobQueue.prototype, "schedule").mockResolvedValue();
    const send = vi.spyOn(JobQueue.prototype, "send").mockResolvedValue("recovery-job");
    const adapters = moneyProcessingOptions();
    const processing = Object.fromEntries(
      enabled.map((name) => [name, adapters[name]]),
    ) as WorkerProcessingOptions;
    const app = createWorkerApp({
      config,
      logger: noopLogger,
      emailTransport: { send: vi.fn() },
      configureProcessing: () => processing,
    });
    try {
      await Promise.all([app.start(), app.start()]);
      const expected = [...recoveryJobs, ...enabled.map((name) => recovery[name])];
      expect(schedule).toHaveBeenCalledTimes(expected.length);
      expect(send).toHaveBeenCalledTimes(expected.length);
      for (const job of expected) {
        expect(schedule).toHaveBeenCalledWith(
          job,
          "* * * * *",
          { version: 1 },
          {
            key: "recovery",
            timezone: "UTC",
            catchUpMissed: true,
          },
        );
        expect(send).toHaveBeenCalledWith(job, { version: 1 });
      }
      for (const name of ["payments", "payouts", "refunds"] as const) {
        if (!enabled.includes(name)) {
          expect(schedule.mock.calls.some(([job]) => job.name === recovery[name].name)).toBe(false);
          expect(send.mock.calls.some(([job]) => job.name === recovery[name].name)).toBe(false);
        }
      }
    } finally {
      await app.stop();
    }
  });

  it("fails startup and closes resources when the initial recovery job cannot be queued", async () => {
    vi.spyOn(JobQueue.prototype, "start").mockResolvedValue();
    const stop = vi.spyOn(JobQueue.prototype, "stop").mockResolvedValue();
    vi.spyOn(JobQueue.prototype, "schedule").mockResolvedValue();
    vi.spyOn(JobQueue.prototype, "send").mockImplementation(async (job) =>
      job.name === recoverRefundsJob.name ? null : "recovery-job",
    );
    const app = createWorkerApp({
      config,
      logger: noopLogger,
      emailTransport: { send: vi.fn() },
      configureProcessing: () => ({ refunds: moneyProcessingOptions().refunds }),
    });
    try {
      await expect(app.start()).rejects.toThrow(
        `Failed to schedule initial ${recoverRefundsJob.name}`,
      );
      expect(stop).toHaveBeenCalledTimes(1);
    } finally {
      await app.stop();
    }
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("fails startup cleanly when a recovery schedule cannot be persisted", async () => {
    const error = new Error("Scheduler unavailable");
    vi.spyOn(JobQueue.prototype, "start").mockResolvedValue();
    const stop = vi.spyOn(JobQueue.prototype, "stop").mockResolvedValue();
    vi.spyOn(JobQueue.prototype, "schedule").mockRejectedValue(error);
    const send = vi.spyOn(JobQueue.prototype, "send").mockResolvedValue("recovery-job");
    const app = createWorkerApp({
      config,
      logger: noopLogger,
      emailTransport: { send: vi.fn() },
    });
    try {
      await expect(app.start()).rejects.toBe(error);
      expect(send).not.toHaveBeenCalled();
      expect(stop).toHaveBeenCalledTimes(1);
    } finally {
      await app.stop();
    }
  });
});
