import { randomUUID } from "node:crypto";
import {
  AssistantGrantClaimsSchema,
  AssistantReadToolSchema,
  type AssistantGrantChannel,
  type AssistantGrantClaims,
  type AssistantGrantScope,
} from "@software/contract";
import { hmacSha256, safeEqual } from "@software/crypto";
import { AppError } from "@software/shared";

const GRANT_TTL_SECONDS = {
  chat: 180,
  voice: 1_200,
} as const satisfies Record<AssistantGrantChannel, number>;

const TOKEN_PREFIX = "assistant-read-v1";
const MAX_TOKEN_LENGTH = 2_048;

function invalidGrant(): AppError {
  return new AppError(
    "unauthorized",
    "Invalid or expired assistant grant.",
  );
}

export function createAssistantGrants(signingKey: Uint8Array) {
  if (signingKey.byteLength !== 32) {
    throw new Error(
      "Assistant grant signing key must contain 32 bytes.",
    );
  }

  const key = Buffer.from(signingKey);

  function sign(payload: string): string {
    return hmacSha256(
      key,
      `${TOKEN_PREFIX}.${payload}`,
      "base64url",
    );
  }

  function issue(
    scope: AssistantGrantScope,
    channel: AssistantGrantChannel,
  ): string {
    const now = Math.floor(Date.now() / 1_000);

    const claims = AssistantGrantClaimsSchema.parse({
      ...scope,
      audience: "assistant-tools",
      channel,
      tools: AssistantReadToolSchema.options,
      grantId: randomUUID(),
      issuedAt: now,
      expiresAt: now + GRANT_TTL_SECONDS[channel],
    });

    const payload = Buffer.from(
      JSON.stringify(claims),
    ).toString("base64url");

    return `${TOKEN_PREFIX}.${payload}.${sign(payload)}`;
  }

  function verify(token: unknown): AssistantGrantClaims {
    if (
      typeof token !== "string" ||
      token.length > MAX_TOKEN_LENGTH
    ) {
      throw invalidGrant();
    }

    try {
      const parts = token.split(".");
      const [prefix, payload, signature] = parts;

      if (
        parts.length !== 3 ||
        prefix !== TOKEN_PREFIX ||
        !payload ||
        !signature ||
        !safeEqual(signature, sign(payload))
      ) {
        throw invalidGrant();
      }

      const decoded = Buffer.from(payload, "base64url");

      if (decoded.toString("base64url") !== payload) {
        throw invalidGrant();
      }

      const claims = AssistantGrantClaimsSchema.parse(
        JSON.parse(decoded.toString("utf8")),
      );

      const now = Math.floor(Date.now() / 1_000);

      if (
        claims.issuedAt > now + 5 ||
        claims.expiresAt <= now ||
        claims.expiresAt - claims.issuedAt !==
          GRANT_TTL_SECONDS[claims.channel]
      ) {
        throw invalidGrant();
      }

      return claims;
    } catch {
      throw invalidGrant();
    }
  }

  return { issue, verify };
}

export type AssistantGrants = ReturnType<
  typeof createAssistantGrants
>;