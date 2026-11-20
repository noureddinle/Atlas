import { DEFAULT_SSE_MAX_DURATION_MS, MemoryConcurrencyLimiter } from "@atlas/infra";
import type { FastifyInstance } from "fastify";
import type { SseAdmission } from "../../src/http/sse/index.js";

/** Isolated transport fixtures test envelopes and cancellation, with fixed test admission. */
export function configureTestSse(app: FastifyInstance): void {
  const controller = new AbortController();
  const limiter = new MemoryConcurrencyLimiter({
    leaseTtlMs: DEFAULT_SSE_MAX_DURATION_MS + 15_000,
  });
  const admission: SseAdmission = {
    maxDurationMs: DEFAULT_SSE_MAX_DURATION_MS,
    signal: controller.signal,
    stop: () => controller.abort(),
    async acquire() {
      const result = await limiter.acquire([{ key: "test-transport", capacity: 1000 }]);
      if (!result.allowed) throw new Error("Test SSE capacity exceeded");
      return result.lease;
    },
    async close() {
      controller.abort();
    },
  };
  app.decorate("sse", admission);
  app.addHook("preClose", async () => admission.stop());
}
