import { createHmac } from "node:crypto";
import {
  type ConcurrencyLease,
  type ConcurrencyLimit,
  type ConcurrencyLimiter,
  type ConcurrencyLimitResult,
  DEFAULT_SSE_MAX_DURATION_MS,
} from "@atlas/infra";
import { AppError } from "@atlas/shared";
import type { FastifyReply, FastifyRequest } from "fastify";

export const SSE_LEASE_GRACE_MS = 15_000;

export interface SseAdmission {
  readonly maxDurationMs: number;
  readonly signal: AbortSignal;
  acquire(request: FastifyRequest, reply: FastifyReply): Promise<ConcurrencyLease>;
  stop(): void;
  close(): Promise<void>;
}

export interface SseAdmissionOptions {
  limiter: ConcurrencyLimiter;
  keySecret: Buffer;
  maxDurationMs?: number;
  maxPerMerchant: number;
  maxPerCredential: number;
  maxPerCheckout: number;
  maxPerIp: number;
}

export function createSseAdmission(options: SseAdmissionOptions): SseAdmission {
  const maxDurationMs = options.maxDurationMs ?? DEFAULT_SSE_MAX_DURATION_MS;
  const capacities = [
    options.maxPerMerchant,
    options.maxPerCredential,
    options.maxPerCheckout,
    options.maxPerIp,
  ];
  if (
    options.keySecret.length < 32 ||
    !capacities.every((value) => Number.isSafeInteger(value) && value > 0) ||
    !Number.isSafeInteger(maxDurationMs) ||
    maxDurationMs <= 0 ||
    maxDurationMs > 2_147_483_647 ||
    !Number.isSafeInteger(options.limiter.leaseTtlMs) ||
    options.limiter.leaseTtlMs < maxDurationMs + SSE_LEASE_GRACE_MS
  ) {
    throw new Error("Invalid SSE admission configuration");
  }
  const controller = new AbortController();
  const leases = new Set<ConcurrencyLease>();
  const pending = new Set<Promise<ConcurrencyLease>>();
  let closing: Promise<void> | undefined;
  const fingerprint = (value: string) =>
    createHmac("sha256", options.keySecret).update(`sse-concurrency:v1:${value}`).digest("hex");

  function unavailable(): AppError {
    return new AppError("service_unavailable", "Stream admission is temporarily unavailable.");
  }

  async function acquireLease(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<ConcurrencyLease> {
    if (controller.signal.aborted) throw unavailable();
    const auth = request.auth;
    if (!auth) throw new AppError("unauthorized", "Stream authentication is required.");
    let limits: ConcurrencyLimit[];
    if (auth.principal.kind === "checkout_token") {
      limits = [
        {
          key: `checkout:${fingerprint(auth.principal.checkoutSessionId)}`,
          capacity: options.maxPerCheckout,
        },
        { key: `checkout-ip:${fingerprint(request.ip)}`, capacity: options.maxPerIp },
      ];
    } else {
      if (!auth.merchant || auth.principal.kind === "mcp_token") {
        throw new AppError("forbidden", "Merchant stream access is required.");
      }
      const principal = auth.principal;
      const id = principal.kind === "api_key" ? principal.apiKey.id : principal.session.id;
      limits = [
        {
          key: `merchant:${fingerprint(auth.merchant.merchantId)}`,
          capacity: options.maxPerMerchant,
        },
        {
          key: `credential:${principal.kind}:${fingerprint(id)}`,
          capacity: options.maxPerCredential,
        },
      ];
    }
    let result: ConcurrencyLimitResult;
    try {
      result = await options.limiter.acquire(limits);
    } catch {
      throw unavailable();
    }
    if (!result.allowed) {
      if (controller.signal.aborted) throw unavailable();
      reply.header("Retry-After", String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))));
      throw new AppError("rate_limited", "Too many open streams. Retry later.");
    }
    const acquired = result.lease;
    let releasing: Promise<void> | undefined;
    const lease: ConcurrencyLease = {
      release: () => {
        releasing ??= Promise.resolve()
          .then(() => acquired.release())
          .finally(() => leases.delete(lease));
        return releasing;
      },
    };
    leases.add(lease);
    if (controller.signal.aborted) {
      await lease.release();
      throw unavailable();
    }
    return lease;
  }

  return {
    maxDurationMs,
    signal: controller.signal,
    stop: () => controller.abort(),
    async acquire(request, reply) {
      const operation = acquireLease(request, reply);
      pending.add(operation);
      try {
        return await operation;
      } finally {
        pending.delete(operation);
      }
    },
    close() {
      closing ??= (async () => {
        controller.abort();
        await Promise.allSettled([...pending]);
        const results = await Promise.allSettled([...leases].map((lease) => lease.release()));
        const failures = results.filter(
          (result): result is PromiseRejectedResult => result.status === "rejected",
        );
        if (failures.length)
          throw new AggregateError(
            failures.map((result) => result.reason),
            "SSE admission cleanup failed.",
          );
      })();
      return closing;
    },
  };
}
