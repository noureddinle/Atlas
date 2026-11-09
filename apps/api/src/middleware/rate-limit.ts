import { createHmac } from "node:crypto";
import type { RateLimiter, RateLimitResult } from "@software/infra";
import { AppError } from "@software/shared";
import type { FastifyReply, FastifyRequest } from "fastify";

export interface RateLimitPolicy {
  bucket: string;
  email?: true;
}

export function createRateLimitMiddleware(options: { limiter: RateLimiter; keySecret: Buffer }) {
  if (options.keySecret.length < 32) throw new Error("Rate-limit keys require a secret");
  const fingerprint = (value: string) =>
    createHmac("sha256", options.keySecret).update(`rate-limit:v1:${value}`).digest("hex");

  return async (
    request: FastifyRequest,
    reply: FastifyReply,
    policy: RateLimitPolicy,
  ): Promise<void> => {
    if (!/^[A-Za-z][A-Za-z0-9:_.-]{0,63}$/.test(policy.bucket)) {
      throw new Error("Invalid rate-limit policy");
    }
    const keys = [`${policy.bucket}:ip:${fingerprint(request.ip)}`];
    const body = request.body;
    if (
      policy.email &&
      body &&
      typeof body === "object" &&
      "email" in body &&
      typeof body.email === "string" &&
      body.email.length <= 254
    ) {
      keys.push(`${policy.bucket}:email:${fingerprint(body.email.trim().toLowerCase())}`);
    }
    for (const key of keys) {
      let result: RateLimitResult;
      try {
        result = await options.limiter.consume(key);
      } catch {
        throw new AppError("service_unavailable", "Request security is temporarily unavailable.");
      }
      if (!result.allowed) {
        reply.header("Retry-After", String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))));
        throw new AppError("rate_limited", "Too many requests. Retry later.");
      }
    }
  };
}

export type RateLimitMiddleware = ReturnType<typeof createRateLimitMiddleware>;
