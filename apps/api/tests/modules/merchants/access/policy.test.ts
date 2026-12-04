import { AppError } from "@atlas/shared";
import { describe, expect, it } from "vitest";
import type { AuthContext } from "../../../../src/modules/auth/identity/index.js";
import {
  requireMerchantPolicy,
  requireMerchantSessionPolicy,
} from "../../../../src/modules/merchants/access/index.js";

const merchantId = "00000000-0000-4000-8000-000000000002";
const userId = "00000000-0000-4000-8000-000000000001";
const sessionId = "00000000-0000-4000-8000-000000000003";
const apiKeyId = "00000000-0000-4000-8000-000000000004";

const policy = {
  roles: ["owner", "admin"],
  apiKeyPermission: "payments:write",
} as const;

function session(role: string): AuthContext {
  return {
    principal: { kind: "session", user: { id: userId }, session: { id: sessionId } },
    merchant: { merchantId: merchantId.toUpperCase(), role },
  } as AuthContext;
}

function apiKey(permissions: string[], keyMerchantId = merchantId): AuthContext {
  return {
    principal: {
      kind: "api_key",
      keyHash: "a".repeat(64),
      apiKey: { id: apiKeyId, merchant_id: keyMerchantId, permissions },
    },
    merchant: { merchantId },
  } as AuthContext;
}

function rejection(fn: () => unknown) {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    const { code, message } = error as AppError;
    return { code, message };
  }
  throw new Error("Expected a rejection.");
}

describe("requireMerchantPolicy", () => {
  it("returns the normalized scope and user actor for an allowed session role", () => {
    expect(requireMerchantPolicy(session("admin"), policy)).toMatchObject({
      scope: { merchant_id: merchantId },
      actor: { kind: "user", id: userId },
    });
  });

  it("rejects a session role outside the policy without a database read", () => {
    expect(rejection(() => requireMerchantPolicy(session("viewer"), policy))).toEqual({
      code: "forbidden",
      message: "Your merchant role does not permit this operation.",
    });
  });

  it("returns the API-key actor when the key holds the permission", () => {
    expect(requireMerchantPolicy(apiKey(["payments:write"]), policy)).toMatchObject({
      scope: { merchant_id: merchantId },
      actor: { kind: "api_key", id: apiKeyId },
    });
  });

  it("rejects an API key without the permission", () => {
    expect(rejection(() => requireMerchantPolicy(apiKey(["payments:read"]), policy))).toEqual({
      code: "forbidden",
      message: "The API key does not permit this operation.",
    });
  });

  it("rejects API keys for session-only policies", () => {
    expect(
      rejection(() =>
        requireMerchantPolicy(apiKey(["payments:write"]), { roles: ["owner", "admin"] }),
      ),
    ).toEqual({ code: "forbidden", message: "The API key does not permit this operation." });
  });

  it("rejects an API key issued for another merchant", () => {
    const other = "00000000-0000-4000-8000-000000000009";
    expect(
      rejection(() => requireMerchantPolicy(apiKey(["payments:write"], other), policy)),
    ).toMatchObject({ code: "forbidden" });
  });

  it("requires authentication and a merchant context", () => {
    expect(rejection(() => requireMerchantPolicy(null, policy))).toEqual({
      code: "unauthorized",
      message: "Authentication failed.",
    });
    expect(
      rejection(() =>
        requireMerchantPolicy({ principal: session("owner").principal } as AuthContext, policy),
      ),
    ).toEqual({ code: "forbidden", message: "Merchant access is required." });
  });
});

describe("requireMerchantSessionPolicy", () => {
  const message = "An owner or admin session is required.";

  it("returns the session actor, user ID and normalized scope", () => {
    expect(requireMerchantSessionPolicy(session("owner"), policy, message)).toMatchObject({
      userId,
      scope: { merchant_id: merchantId },
      principal: { kind: "session" },
    });
  });

  it("uses the caller's message for API keys and disallowed roles", () => {
    for (const context of [apiKey(["payments:write"]), session("developer")]) {
      expect(rejection(() => requireMerchantSessionPolicy(context, policy, message))).toEqual({
        code: "forbidden",
        message,
      });
    }
  });

  it("requires authentication", () => {
    expect(rejection(() => requireMerchantSessionPolicy(null, policy, message))).toEqual({
      code: "unauthorized",
      message: "Authentication failed.",
    });
  });
});
