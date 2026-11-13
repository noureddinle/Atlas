import { getConfig } from "@software/config";
import { JobQueue, noopLogger } from "@software/infra";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createWorkerApp } from "../src/app.js";
import { createWorkerModules } from "../src/bootstrap/index.js";

// Exercise app composition without connecting to PostgreSQL or an email provider.
vi.mock("../src/bootstrap/index.js", async (original) => ({
  ...(await original<typeof import("../src/bootstrap/index.js")>()),
  waitForWorkerDatabase: vi.fn(async () => {}),
  createWorkerModules: vi.fn(() => ({ jobs: [], register: vi.fn(async () => {}) })),
}));

const config = getConfig({
  DATABASE_URL: "postgresql://synthetic:synthetic@127.0.0.1:1/software_test",
  AI_SERVICE_URL: "http://localhost:8000",
  AI_SERVICE_SECRET: "synthetic-test-internal-secret-value",
  ASSISTANT_TOOL_SIGNING_KEY: "c".repeat(64),
  BLIND_INDEX_KEY: "d".repeat(64),
  ENCRYPTION_KEY: "a".repeat(64),
  CRYPTO_KEY_PROVIDER: "local",
  API_KEY_PEPPER: "b".repeat(64),
  WEB_ORIGIN: "http://localhost:5173",
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
});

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
