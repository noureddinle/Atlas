import { getConfig } from "@atlas/config";
import type { ConcurrencyLimiter } from "@atlas/infra";
import type { FastifyReply, FastifyRequest } from "fastify";
import { describe, expect, it, vi } from "vitest";
import { createConfiguredSseAdmission } from "../../src/bootstrap/sse.js";

const config = getConfig({
  DATABASE_URL: "postgresql://synthetic@127.0.0.1:1/unused",
  AI_SERVICE_URL: "http://127.0.0.1:1",
  AI_SERVICE_SECRET: "synthetic-test-internal-secret-value",
  CHAT_TOOL_SIGNING_KEY: "c".repeat(64),
  BLIND_INDEX_KEY: "d".repeat(64),
  ENCRYPTION_KEY: "a".repeat(64),
  CRYPTO_KEY_PROVIDER: "local",
  API_KEY_PEPPER: "b".repeat(64),
  WEB_ORIGIN: "http://localhost:5173",
  NODE_ENV: "test",
});

describe("configured SSE admission", () => {
  it("uses local leases for development and closes once", async () => {
    const managed = await createConfiguredSseAdmission(config);
    expect(managed.admission.maxDurationMs).toBe(60_000);
    expect(managed.admission.signal.aborted).toBe(false);
    const closing = managed.close();
    expect(managed.close()).toBe(closing);
    await closing;
    expect(managed.admission.signal.aborted).toBe(true);
  });

  it("requires shared concurrency limits in production", async () => {
    await expect(
      createConfiguredSseAdmission({ ...config, NODE_ENV: "production" }),
    ).rejects.toThrow(/requires REDIS_URL/);
  });

  it("releases owned leases while leaving an injected backend owned by its caller", async () => {
    const release = vi.fn(async () => {});
    const close = vi.fn();
    const limiter: ConcurrencyLimiter & { close(): void } = {
      leaseTtlMs: 75_000,
      acquire: async () => ({ allowed: true, lease: { release } }),
      close,
    };
    const managed = await createConfiguredSseAdmission(config, limiter);
    const request = {
      auth: {
        principal: { kind: "session", session: { id: "one" } },
        merchant: { merchantId: "merchant" },
      },
    } as unknown as FastifyRequest;
    await managed.admission.acquire(request, { header() {} } as unknown as FastifyReply);
    await managed.close();
    expect(release).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
  });
});
