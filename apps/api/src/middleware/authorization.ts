import { EnvironmentModeSchema, UuidSchema } from "@software/contract";
import { type DatabaseClient, touchApiKey, withTransaction } from "@software/db";
import { AppError } from "@software/shared";
import { z } from "zod";
import { requireMerchantAccess } from "../modules/merchants/access.js";
import type { AuthorizeRequest, MerchantScope } from "./types.js";

const merchantScopeSchema = z.object({
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema.optional(),
});

function authenticationFailed(): AppError {
  return new AppError("unauthorized", "Authentication failed.");
}

export function createAuthorization(db: DatabaseClient): AuthorizeRequest {
  return async (principal, policy, params) => {
    if (policy.kind === "public") {
      return null;
    }

    if (!principal) {
      throw authenticationFailed();
    }

    if (policy.kind === "checkout_token") {
      if (principal.kind !== "checkout_token") {
        throw authenticationFailed();
      }

      return { principal };
    }

    if (policy.kind === "session") {
      if (principal.kind !== "session") {
        throw authenticationFailed();
      }

      if (policy.verifiedEmail && principal.user.email_verified_at === null) {
        throw new AppError("forbidden", "Verify your email before continuing.");
      }

      return { principal };
    }

    if (policy.kind !== "merchant") {
      throw new Error("Unsupported access policy.");
    }

    const parsed = merchantScopeSchema.safeParse(params);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid merchant or mode.");
    }

    const scope: MerchantScope = {
      merchantId: parsed.data.merchantId.toLowerCase(),
      ...(parsed.data.mode === undefined ? {} : { mode: parsed.data.mode }),
    };

    if (principal.kind === "session") {
      const merchant = await requireMerchantAccess(
        db,
        principal.user.id,
        scope.merchantId,
        policy.roles,
      );

      return {
        principal,
        merchant: {
          ...scope,
          role: merchant.membership_role,
        },
      };
    }

    if (
      principal.kind !== "api_key" ||
      policy.apiKeyPermission === undefined ||
      principal.apiKey.merchant_id !== scope.merchantId ||
      principal.apiKey.mode !== scope.mode ||
      !principal.apiKey.permissions.includes(policy.apiKeyPermission)
    ) {
      throw authenticationFailed();
    }

    const apiKey = await withTransaction(db, (trx) =>
      touchApiKey(trx, {
        merchant_id: scope.merchantId,
        mode: principal.apiKey.mode,
        api_key_id: principal.apiKey.id,
      }),
    );

    if (
      !apiKey ||
      apiKey.merchant_id !== scope.merchantId ||
      apiKey.mode !== scope.mode ||
      !apiKey.permissions.includes(policy.apiKeyPermission)
    ) {
      throw authenticationFailed();
    }

    return {
      principal: {
        ...principal,
        apiKey,
      },
      merchant: scope,
    };
  };
}
