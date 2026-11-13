import type { CreateApiKeyBody } from "@software/contract";
import { LocalKeyProvider } from "@software/crypto";
import type { ApiKey, DatabaseClient, Membership, Merchant, User } from "@software/db";
import { AppError } from "@software/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IdempotencyPayload } from "../../../src/idempotency/index.js";
import { createApiKeysService } from "../../../src/modules/api-keys/index.js";
import { createApiCrypto } from "../../../src/modules/crypto/index.js";

interface StoredRequest {
  hash: string;
  code: number | null;
  body: IdempotencyPayload;
}

const mocks = vi.hoisted(() => ({
  depth: 0,
  calls: [] as string[],
  records: new Map<string, StoredRequest>(),
  lockMerchantById: vi.fn(),
  lockUserForAuthorization: vi.fn(),
  findMerchantMember: vi.fn(),
  createApiKey: vi.fn(),
  appendAuditLog: vi.fn(),
  completeIdempotentRequest: vi.fn(),
}));

vi.mock("@software/db", async (original) => {
  const record =
    (name: string, fn: (...args: never[]) => unknown) =>
    (...args: never[]) => {
      mocks.calls.push(name);
      return fn(...args);
    };
  return {
    ...(await original<typeof import("@software/db")>()),
    withTransaction: async (_db: unknown, fn: (trx: unknown) => Promise<unknown>) => {
      mocks.depth++;
      try {
        return await fn({});
      } finally {
        mocks.depth--;
      }
    },
    beginIdempotentRequest: record(
      "beginIdempotentRequest",
      async (_trx: unknown, input: { idempotency_key: string; request_hash: string }) => {
        const existing = mocks.records.get(input.idempotency_key);
        if (existing) {
          if (existing.hash !== input.request_hash) return { state: "mismatch" };
          return existing.code === null
            ? { state: "in_progress" }
            : { state: "replay", response_code: existing.code, response_body: existing.body };
        }
        mocks.records.set(input.idempotency_key, {
          hash: input.request_hash,
          code: null,
          body: null,
        });
        return { state: "started", recovered: false, lock_token: "synthetic-lock" };
      },
    ),
    completeIdempotentRequest: record("completeIdempotentRequest", mocks.completeIdempotentRequest),
    lockMerchantById: record("lockMerchantById", mocks.lockMerchantById),
    lockUserForAuthorization: record("lockUserForAuthorization", mocks.lockUserForAuthorization),
    findMerchantMember: record("findMerchantMember", mocks.findMerchantMember),
    createApiKey: record("createApiKey", mocks.createApiKey),
    appendAuditLog: record("appendAuditLog", mocks.appendAuditLog),
  };
});

const userId = "00000000-0000-4000-8000-000000000001";
const merchantId = "00000000-0000-4000-8000-000000000002";
const apiKeyId = "00000000-0000-4000-8000-000000000003";
const createdAt = new Date("2026-01-01T00:00:00Z");
const params = { merchantId, mode: "test" } as const;
const body: CreateApiKeyBody = {
  label: "Synthetic server",
  permissions: ["payments:write", "payments:read"],
  ttlSeconds: 3600,
};

const user: User = {
  id: userId,
  email: "owner@example.invalid",
  full_name: "Synthetic Owner",
  phone: null,
  preferred_lang: "fr",
  email_verified_at: createdAt,
  disabled_at: null,
  password_changed_at: null,
  created_at: createdAt,
  updated_at: createdAt,
};
const merchant = (status: Merchant["status"] = "approved"): Merchant => ({
  id: merchantId,
  type: "auto_entrepreneur",
  status,
  legal_name: "Synthetic Merchant",
  display_name: "Synthetic Shop",
  ice: null,
  identifiant_fiscal: null,
  vat_status: "unknown",
  vat_exemption_reason: null,
  vat_exemption_reference: null,
  rc_number: null,
  ae_number: "AE-000001",
  activity: null,
  city: null,
  logo_url: null,
  approved_at: status === "approved" ? createdAt : null,
  created_at: createdAt,
  updated_at: createdAt,
});
const owner: Membership = {
  merchant_id: merchantId,
  user_id: userId,
  role: "owner",
  created_at: createdAt,
};

const service = createApiKeysService({
  db: {} as DatabaseClient,
  crypto: createApiCrypto({
    apiKeyPepper: Buffer.alloc(32, 1),
    blindIndexKey: Buffer.alloc(32, 2),
    keyProvider: new LocalKeyProvider({
      keys: { test: Buffer.alloc(32, 3) },
      currentKeyId: "test",
    }),
  }),
});
const create = (key: string, input: CreateApiKeyBody = body, mode: "test" | "live" = "test") =>
  service.create(userId, { ...params, mode }, input, key);

async function errorCode(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(AppError);
  return (error as AppError).code;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.depth = 0;
  mocks.calls.length = 0;
  mocks.records.clear();
  mocks.lockMerchantById.mockResolvedValue(merchant());
  mocks.lockUserForAuthorization.mockResolvedValue(user);
  mocks.findMerchantMember.mockResolvedValue(owner);
  mocks.createApiKey.mockImplementation(
    async (
      _trx: unknown,
      input: Pick<ApiKey, "merchant_id" | "mode" | "prefix" | "label" | "permissions">,
    ): Promise<ApiKey> => ({
      id: apiKeyId,
      merchant_id: input.merchant_id,
      mode: input.mode,
      prefix: input.prefix,
      label: input.label,
      permissions: input.permissions,
      created_at: createdAt,
      last_used_at: null,
      expires_at: new Date("2026-01-01T01:00:00Z"),
      revoked_at: null,
    }),
  );
  mocks.appendAuditLog.mockImplementation(async () => {
    expect(mocks.depth).toBe(1);
  });
  mocks.completeIdempotentRequest.mockImplementation(
    async (
      _trx: unknown,
      input: { idempotency_key: string; response_code: number; response_body: IdempotencyPayload },
    ) => {
      expect(mocks.depth).toBe(1);
      const row = mocks.records.get(input.idempotency_key);
      if (!row) return false;
      row.code = input.response_code;
      row.body = input.response_body;
      return true;
    },
  );
});

describe("API key creation", () => {
  it("authorizes, issues and audits a key in one transaction", async () => {
    const created = await create("create-key-1");

    expect(mocks.calls).toEqual([
      "lockMerchantById",
      "lockUserForAuthorization",
      "findMerchantMember",
      "beginIdempotentRequest",
      "createApiKey",
      "appendAuditLog",
      "completeIdempotentRequest",
    ]);
    expect(created.secret).toMatch(/^sk_test_/);
    expect(created.apiKey).toMatchObject({
      id: apiKeyId,
      prefix: created.secret.slice(0, 16),
      permissions: ["payments:read", "payments:write"],
    });
    expect(mocks.createApiKey).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ ttl_seconds: 3600 }),
    );
    expect(JSON.stringify(mocks.createApiKey.mock.calls)).not.toContain(created.secret);
    expect(mocks.appendAuditLog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        merchant_id: merchantId,
        actor: { kind: "user", id: userId },
        action: "api_key.created",
        target: { kind: "api_key", id: apiKeyId },
      }),
    );
  });

  it("stores only an encrypted copy of the one-time secret for replays", async () => {
    const created = await create("create-key-1");

    const stored = mocks.records.get("create-key-1");
    expect(stored).toMatchObject({ code: 201, body: { format: "encrypted-v1" } });
    expect(JSON.stringify(stored?.body)).not.toContain(created.secret);
  });

  it("replays the same secret without issuing another key, after re-checking access", async () => {
    const first = await create("create-key-1");
    mocks.calls.length = 0;

    const replay = await create("create-key-1");

    expect(replay).toEqual(first);
    expect(mocks.calls).toEqual([
      "lockMerchantById",
      "lockUserForAuthorization",
      "findMerchantMember",
      "beginIdempotentRequest",
    ]);
    expect(mocks.createApiKey).toHaveBeenCalledTimes(1);
    expect(mocks.appendAuditLog).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      "the membership is removed",
      () => mocks.findMerchantMember.mockResolvedValue(undefined),
      "not_found",
    ],
    [
      "the role is downgraded",
      () => mocks.findMerchantMember.mockResolvedValue({ ...owner, role: "developer" }),
      "forbidden",
    ],
    [
      "the user is disabled",
      () => mocks.lockUserForAuthorization.mockResolvedValue({ ...user, disabled_at: createdAt }),
      "unauthorized",
    ],
    [
      "the merchant is suspended",
      () => mocks.lockMerchantById.mockResolvedValue(merchant("suspended")),
      "forbidden",
    ],
  ])("refuses to replay the secret once %s", async (_case, revoke, code) => {
    await create("create-key-1");
    revoke();
    mocks.calls.length = 0;

    expect(await errorCode(create("create-key-1"))).toBe(code);
    expect(mocks.calls).not.toContain("beginIdempotentRequest");
  });

  it("treats the same permissions in another order as the same request", async () => {
    const first = await create("create-key-1");

    const reordered = await create("create-key-1", {
      ...body,
      permissions: ["payments:read", "payments:write"],
    });

    expect(reordered).toEqual(first);
    expect(mocks.createApiKey).toHaveBeenCalledTimes(1);
  });

  it("rejects a reused idempotency key with a different request", async () => {
    await create("create-key-1");

    expect(await errorCode(create("create-key-1", { ...body, label: "Other server" }))).toBe(
      "idempotency_conflict",
    );
    expect(mocks.createApiKey).toHaveBeenCalledTimes(1);
  });

  it("does not issue live keys for a merchant that is not approved", async () => {
    mocks.lockMerchantById.mockResolvedValue(merchant("submitted"));

    expect(await errorCode(create("create-key-live", body, "live"))).toBe("forbidden");
    expect(mocks.calls).not.toContain("beginIdempotentRequest");
    expect(mocks.createApiKey).not.toHaveBeenCalled();
  });

  it("rejects an invalid body before opening a transaction", async () => {
    expect(
      await errorCode(
        create("create-key-1", { ...body, permissions: ["payments:read", "payments:read"] }),
      ),
    ).toBe("validation_error");
    expect(mocks.calls).toEqual([]);
  });
});
