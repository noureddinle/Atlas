import { createHmac } from "node:crypto";
import type { RateLimiter, RateLimitResult } from "@atlas/infra";
import { AppError } from "@atlas/shared";
import type { FastifyReply, FastifyRequest } from "fastify";

export type RateLimitPolicy =
  | {
      bucket: string;
      subject?: "ip";
      email?: true;
    }
  | {
      bucket: string;
      subject: "merchant" | "api_key";
      email?: never;
    };

export function createRateLimitMiddleware(options: {
  limiter: RateLimiter;
  keySecret: Buffer;
}) {
  if (options.keySecret.length < 32) {
    throw new Error("Rate-limit keys require a secret");
  }

  const fingerprint = (value: string) =>
    createHmac("sha256", options.keySecret)
      .update(`rate-limit:v1:${value}`)
      .digest("hex");

  return async (
    request: FastifyRequest,
    reply: FastifyReply,
    policy: RateLimitPolicy,
  ): Promise<void> => {
    if (!/^[A-Za-z][A-Za-z0-9:_.-]{0,63}$/.test(policy.bucket)) {
      throw new Error("Invalid rate-limit policy");
    }

    const subject = policy.subject ?? "ip";
    let identity: string;

    switch (subject) {
      case "ip":
        identity = request.ip;
        break;

      case "merchant": {
        const merchant = request.auth?.merchant;

        if (!merchant) {
          throw new Error(
            "Merchant rate limits require authorized merchant access.",
          );
        }

        identity = merchant.merchantId;
        break;
      }

      case "api_key": {
        const auth = request.auth;

        if (!auth?.merchant || auth.principal.kind !== "api_key") {
          throw new Error(
            "API-key rate limits require authorized merchant access.",
          );
        }

        identity = auth.principal.apiKey.id;
        break;
      }

      default:
        throw new Error("Unsupported rate-limit subject.");
    }

    const keys = [
      `${policy.bucket}:${subject}:${fingerprint(identity)}`,
    ];

    const body = request.body;

    if (
      subject === "ip" &&
      policy.email &&
      body &&
      typeof body === "object" &&
      "email" in body &&
      typeof body.email === "string" &&
      body.email.length <= 254
    ) {
      keys.push(
        `${policy.bucket}:email:${fingerprint(
          body.email.trim().toLowerCase(),
        )}`,
      );
    }

    for (const key of keys) {
      let result: RateLimitResult;

      try {
        result = await options.limiter.consume(key);
      } catch {
        throw new AppError(
          "service_unavailable",
          "Request security is temporarily unavailable.",
        );
      }

      if (!result.allowed) {
        reply.header(
          "Retry-After",
          String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))),
        );

        throw new AppError(
          "rate_limited",
          "Too many requests. Retry later.",
        );
      }
    }
  };
}

export type RateLimitMiddleware =
  ReturnType<typeof createRateLimitMiddleware>;