import { type DatabaseClient, findMerchantForUser, touchApiKey, withTransaction } from "@atlas/db";
import { AppError } from "@atlas/shared";
import { parseMerchantScope, requireMerchantAccess } from "../modules/merchants/access/index.js";
import type { AuthorizeRequest } from "./types.js";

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

    if (policy.kind === "mcp_token") {
      if (principal.kind !== "mcp_token") {
        throw authenticationFailed();
      }

      const { merchant_id, user_id } = principal.grant;
      const merchant = await findMerchantForUser(db, merchant_id, user_id);

      // A 401 makes the client ask for access again; any other status would leave it stuck.
      if (!merchant) {
        throw authenticationFailed();
      }

      return {
        principal,
        merchant: { merchantId: merchant_id, role: merchant.membership_role },
      };
    }

    const scope = parseMerchantScope(params);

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
      !principal.apiKey.permissions.includes(policy.apiKeyPermission)
    ) {
      throw authenticationFailed();
    }

    const apiKey = await withTransaction(db, (trx) =>
      touchApiKey(trx, {
        merchant_id: scope.merchantId,
        api_key_id: principal.apiKey.id,
      }),
    );

    if (
      !apiKey ||
      apiKey.merchant_id !== scope.merchantId ||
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
