import {
  AuthorizationHeadersSchema,
  PublicCheckoutParamsSchema,
} from "@software/contract";
import { parseApiKey } from "@software/crypto";
import { findActiveApiKeyByHash } from "@software/db";
import { AppError } from "@software/shared";
import type {
  AuthenticateRequest,
  MiddlewareOptions,
} from "./types.js";

function authenticationFailed(): AppError {
  return new AppError("unauthorized", "Authentication failed.");
}

export function createAuthentication({
  db,
  sessions,
  apiKeyHasher,
  checkout,
}: MiddlewareOptions): AuthenticateRequest {
  return async (input, policy) => {
    if (policy.kind === "public") {
      return null;
    }

    if (policy.kind === "checkout_token") {
      const parsed = PublicCheckoutParamsSchema.safeParse(
        input.params,
      );

      if (!parsed.success) {
        throw authenticationFailed();
      }

      if (!checkout) {
        throw new AppError(
          "service_unavailable",
          "Checkout authentication is unavailable.",
        );
      }

      return checkout.authenticate(parsed.data.checkoutToken);
    }

    const headers = AuthorizationHeadersSchema.safeParse(
      input.headers,
    );

    if (!headers.success) {
      throw authenticationFailed();
    }

    const token = headers.data.authorization.slice(7);

    if (token.startsWith("sk_") || token.startsWith("pk_")) {
      if (
        policy.kind !== "merchant" ||
        policy.apiKeyPermission === undefined
      ) {
        throw authenticationFailed();
      }

      const parsed = parseApiKey(token);

      if (parsed?.type !== "sk") {
        throw authenticationFailed();
      }

      const keyHash = apiKeyHasher.hash(token);

      const apiKey = await findActiveApiKeyByHash(db, {
        key_hash: keyHash,
        mode: parsed.mode,
        required_permission: policy.apiKeyPermission,
      });

      if (!apiKey) {
        throw authenticationFailed();
      }

      return {
        kind: "api_key",
        apiKey,
        keyHash,
      };
    }

    const identity = await sessions.authenticate(token);

    return {
      ...identity,
      kind: "session",
    };
  };
}