import {
  type ConcurrencyLease,
  type ConcurrencyLimit,
  type ConcurrencyLimiter,
  MemoryConcurrencyLimiter,
} from "@atlas/infra";
import type { FastifyReply, FastifyRequest } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSseAdmission, type SseAdmission } from "../../../src/http/sse/index.js";

const admissions: SseAdmission[] = [];
afterEach(async () => {
  await Promise.all(admissions.splice(0).map((admission) => admission.close()));
});
function admission(
  limiter: ConcurrencyLimiter = new MemoryConcurrencyLimiter({ leaseTtlMs: 75_000 }),
  overrides = {},
) {
  const result = createSseAdmission({
    limiter,
    keySecret: Buffer.alloc(32, 7),
    maxPerMerchant: 2,
    maxPerCredential: 1,
    maxPerCheckout: 1,
    maxPerIp: 1,
    ...overrides,
  });
  admissions.push(result);
  return result;
}
function request(
  kind: "session" | "api_key" | "checkout_token",
  id: string,
  merchantId = "merchant-one",
  ip = "203.0.113.1",
  mode = "test",
) {
  const principal =
    kind === "session"
      ? { kind, session: { id } }
      : kind === "api_key"
        ? { kind, apiKey: { id } }
        : { kind, checkoutSessionId: id };
  return {
    ip,
    auth: { principal, ...(kind === "checkout_token" ? {} : { merchant: { merchantId, mode } }) },
  } as unknown as FastifyRequest;
}
function reply() {
  const headers = new Map<string, string>();
  return {
    headers,
    response: {
      header: (name: string, value: string) => headers.set(name, value),
    } as unknown as FastifyReply,
  };
}

describe("SSE admission policy", () => {
  it("applies a credential cap without holding another merchant slot after rejection", async () => {
    const gate = admission();
    const first = await gate.acquire(request("session", "one"), reply().response);
    const denied = reply();
    await expect(gate.acquire(request("session", "one"), denied.response)).rejects.toHaveProperty(
      "code",
      "rate_limited",
    );
    expect(Number(denied.headers.get("Retry-After"))).toBeGreaterThan(0);
    const second = await gate.acquire(request("api_key", "two"), reply().response);
    await expect(
      gate.acquire(request("session", "three"), reply().response),
    ).rejects.toHaveProperty("code", "rate_limited");
    await first.release();
    await second.release();
  });

  it("shares merchant capacity across credentials and modes while isolating other merchants", async () => {
    const gate = admission();
    await gate.acquire(request("api_key", "one", "first", undefined, "test"), reply().response);
    await gate.acquire(request("api_key", "two", "first", undefined, "live"), reply().response);
    await expect(
      gate.acquire(request("api_key", "three", "first"), reply().response),
    ).rejects.toHaveProperty("code", "rate_limited");
    await expect(
      gate.acquire(request("api_key", "four", "second"), reply().response),
    ).resolves.toBeDefined();
  });

  it("caps a session across merchants and keeps session/key namespaces distinct", async () => {
    const gate = admission();
    await gate.acquire(request("session", "same", "first"), reply().response);
    await expect(
      gate.acquire(request("session", "same", "second"), reply().response),
    ).rejects.toHaveProperty("code", "rate_limited");
    await expect(
      gate.acquire(request("api_key", "same", "second"), reply().response),
    ).resolves.toBeDefined();
  });

  it("limits checkout capabilities and public IPs atomically", async () => {
    const gate = admission();
    await gate.acquire(
      request("checkout_token", "one", undefined, "203.0.113.1"),
      reply().response,
    );
    await expect(
      gate.acquire(request("checkout_token", "one", undefined, "203.0.113.2"), reply().response),
    ).rejects.toHaveProperty("code", "rate_limited");
    await expect(
      gate.acquire(request("checkout_token", "two", undefined, "203.0.113.2"), reply().response),
    ).resolves.toBeDefined();
    await expect(
      gate.acquire(request("checkout_token", "three", undefined, "203.0.113.2"), reply().response),
    ).rejects.toHaveProperty("code", "rate_limited");
  });

  it("places only hashed identities in backend keys", async () => {
    const acquire = vi.fn(async (_limits: readonly ConcurrencyLimit[]) => ({
      allowed: true as const,
      lease: { release: async () => {} },
    }));
    const gate = admission({ leaseTtlMs: 75_000, acquire });
    await gate.acquire(
      request("api_key", "private-key-id", "private-merchant-id"),
      reply().response,
    );
    const limits = acquire.mock.calls[0]?.[0];
    expect(limits?.[0]?.key).toMatch(/^merchant:[a-f0-9]{64}$/);
    expect(limits?.[1]?.key).toMatch(/^credential:api_key:[a-f0-9]{64}$/);
    expect(JSON.stringify(limits)).not.toContain("private-key-id");
    expect(JSON.stringify(limits)).not.toContain("private-merchant-id");
  });

  it("maps backend failures to service unavailable", async () => {
    const gate = admission({
      leaseTtlMs: 75_000,
      acquire: async () => {
        throw new Error("private-backend-details");
      },
    });
    await expect(gate.acquire(request("session", "one"), reply().response)).rejects.toMatchObject({
      code: "service_unavailable",
      message: "Stream admission is temporarily unavailable.",
    });
  });

  it("rejects missing authenticated identities before consulting the backend", async () => {
    const acquire = vi.fn();
    const gate = admission({ leaseTtlMs: 75_000, acquire });
    await expect(
      gate.acquire({ auth: null } as unknown as FastifyRequest, reply().response),
    ).rejects.toHaveProperty("code", "unauthorized");
    await expect(
      gate.acquire(
        {
          auth: { principal: { kind: "session", session: { id: "one" } } },
        } as unknown as FastifyRequest,
        reply().response,
      ),
    ).rejects.toHaveProperty("code", "forbidden");
    expect(acquire).not.toHaveBeenCalled();
  });

  it("releases active leases once and closes admission during shutdown", async () => {
    const release = vi.fn(async () => {});
    const gate = admission({
      leaseTtlMs: 75_000,
      acquire: async () => ({ allowed: true, lease: { release } }),
    });
    const lease = await gate.acquire(request("session", "one"), reply().response);
    const closing = gate.close();
    expect(gate.close()).toBe(closing);
    await closing;
    await lease.release();
    expect(release).toHaveBeenCalledTimes(1);
    expect(gate.signal.aborted).toBe(true);
    await expect(gate.acquire(request("session", "one"), reply().response)).rejects.toHaveProperty(
      "code",
      "service_unavailable",
    );
  });

  it("releases an acquisition that completes after shutdown begins", async () => {
    let complete: ((result: { allowed: true; lease: ConcurrencyLease }) => void) | undefined;
    const deferred = new Promise<{ allowed: true; lease: ConcurrencyLease }>((resolve) => {
      complete = resolve;
    });
    const release = vi.fn(async () => {});
    const gate = admission({ leaseTtlMs: 75_000, acquire: () => deferred });
    const pending = gate.acquire(request("session", "one"), reply().response);
    const rejection = expect(pending).rejects.toHaveProperty("code", "service_unavailable");
    const closing = gate.close();
    complete?.({ allowed: true, lease: { release } });
    await rejection;
    await closing;
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("rejects leases that can expire before the connection deadline", () => {
    expect(() => admission(new MemoryConcurrencyLimiter({ leaseTtlMs: 1000 }))).toThrow(
      "Invalid SSE admission configuration",
    );
  });
});
