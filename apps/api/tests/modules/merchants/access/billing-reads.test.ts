import type { ApiKeyPermission, ListSubscriptionInvoicesQuery } from "@atlas/contract";
import type { ApiKey, DatabaseClient } from "@atlas/db";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "../../../../src/modules/auth/identity/index.js";
import { createInvoiceStreamReadService } from "../../../../src/modules/invoices/reads.js";
import {
  createSubscriptionInvoiceReadService,
  createSubscriptionStreamReadService,
} from "../../../../src/modules/subscriptions/reads.js";
import { openInvoice } from "../../invoices/stream-fixtures.js";
import { pending } from "../../subscriptions/stream-fixtures.js";

const mocks = vi.hoisted(() => ({
  findActiveApiKeyByHash: vi.fn(),
  findActiveUserSessionById: vi.fn(),
  findInvoiceById: vi.fn(),
  findSubscriptionById: vi.fn(),
  getInvoiceBalance: vi.fn(),
  requireMerchantAccess: vi.fn(),
}));
vi.mock("@atlas/db", async (original) => ({
  ...(await original<typeof import("@atlas/db")>()),
  findActiveApiKeyByHash: mocks.findActiveApiKeyByHash,
  findActiveUserSessionById: mocks.findActiveUserSessionById,
  findInvoiceById: mocks.findInvoiceById,
  findSubscriptionById: mocks.findSubscriptionById,
  getInvoiceBalance: mocks.getInvoiceBalance,
}));
vi.mock("../../../../src/modules/merchants/access/membership.js", async (original) => ({
  ...(await original<typeof import("../../../../src/modules/merchants/access/membership.js")>()),
  requireMerchantAccess: mocks.requireMerchantAccess,
}));
vi.mock("../../../../src/modules/invoices/mappers.js", async (original) => ({
  ...(await original<typeof import("../../../../src/modules/invoices/mappers.js")>()),
  toInvoiceDto: (row: { dto: unknown }) => row.dto,
  toInvoiceBalanceDto: (row: { dto: unknown }) => row.dto,
}));
vi.mock("../../../../src/modules/subscriptions/mappers.js", async (original) => ({
  ...(await original<typeof import("../../../../src/modules/subscriptions/mappers.js")>()),
  toSubscriptionDto: (row: { dto: unknown }) => row.dto,
}));

const id = openInvoice.invoice.id;
const other = "aaaaaaaa-aaaa-4aaa-8aaa-000000000002";
const at = new Date("2026-11-01T00:00:00Z");
const key: ApiKey = {
  id,
  merchant_id: id,
  mode: "test",
  prefix: "sk_test_fixture1",
  label: "Read fixture",
  permissions: [],
  created_at: at,
  last_used_at: null,
  expires_at: new Date("2099-01-01"),
  revoked_at: null,
};
let active: ApiKey | undefined;
const trx = { fixture: "snapshot transaction" };
const transaction = {
  setIsolationLevel: vi.fn().mockReturnThis(),
  setAccessMode: vi.fn().mockReturnThis(),
  execute: async (read: (db: unknown) => Promise<unknown>) => read(trx),
};
const db = { transaction: () => transaction } as unknown as DatabaseClient;
function context(permission: ApiKeyPermission): AuthContext {
  return {
    principal: {
      kind: "api_key",
      apiKey: { ...key, permissions: [permission] },
      keyHash: "a".repeat(64),
    },
    merchant: { merchantId: id, mode: "test" },
  };
}
const session = {
  principal: { kind: "session", user: { id }, session: { id } },
  merchant: { merchantId: id, mode: "test", role: "owner" },
} as AuthContext;
const cases = [
  {
    name: "invoice",
    permission: "invoices:read" as const,
    read: createInvoiceStreamReadService({ db }).getSnapshot,
    record: mocks.findInvoiceById,
    snapshot: openInvoice,
    authDb: trx,
  },
  {
    name: "subscription",
    permission: "subscriptions:read" as const,
    read: createSubscriptionStreamReadService({ db }).getSnapshot,
    record: mocks.findSubscriptionById,
    snapshot: pending,
    authDb: db,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  active = { ...key, permissions: [] };
  mocks.findActiveApiKeyByHash.mockImplementation(
    async (_db: unknown, input: { required_permission: ApiKeyPermission }) =>
      active?.permissions.includes(input.required_permission) ? active : undefined,
  );
  mocks.findActiveUserSessionById.mockResolvedValue({ id });
  mocks.requireMerchantAccess.mockResolvedValue({ membership_role: "owner" });
  mocks.findInvoiceById.mockResolvedValue({ id, dto: openInvoice.invoice });
  mocks.getInvoiceBalance.mockResolvedValue({ dto: openInvoice.balance });
  mocks.findSubscriptionById.mockResolvedValue({ id, dto: pending.subscription });
});

describe.each(cases)(
  "$name stream read authorization",
  ({ permission, read, record, snapshot, authDb }) => {
    it("accepts a correctly scoped API key and refreshes its grant before exposing records", async () => {
      active = { ...key, permissions: [permission] };
      expect(await read(context(permission), id, new AbortController().signal)).toEqual(snapshot);
      expect(mocks.findActiveApiKeyByHash).toHaveBeenCalledExactlyOnceWith(authDb, {
        key_hash: "a".repeat(64),
        mode: "test",
        required_permission: permission,
      });
      expect(mocks.findActiveUserSessionById).not.toHaveBeenCalled();
      expect(record.mock.invocationCallOrder[0]).toBeGreaterThan(
        mocks.findActiveApiKeyByHash.mock.invocationCallOrder[0] ?? 0,
      );
    });

    it("rejects revoked keys before the next snapshot read", async () => {
      active = { ...key, permissions: [permission] };
      const actor = context(permission);
      await read(actor, id, new AbortController().signal);
      active = undefined;
      await expect(read(actor, id, new AbortController().signal)).rejects.toHaveProperty(
        "code",
        "unauthorized",
      );
      expect(record).toHaveBeenCalledTimes(1);
    });

    it("rejects a write-only key before reading a snapshot", async () => {
      active = { ...key, permissions: [permission.replace(":read", ":write") as ApiKeyPermission] };
      await expect(
        read(context(permission), id, new AbortController().signal),
      ).rejects.toHaveProperty("code", "unauthorized");
      expect(record).not.toHaveBeenCalled();
    });

    it("rejects a replacement key identity returned by fresh authorization", async () => {
      active = { ...key, id: other, permissions: [permission] };
      await expect(
        read(context(permission), id, new AbortController().signal),
      ).rejects.toHaveProperty("code", "unauthorized");
      expect(record).not.toHaveBeenCalled();
    });

    it.each(["merchant", "mode"] as const)(
      "rejects a mismatched %s before reading",
      async (mismatch) => {
        active = { ...key, permissions: [permission] };
        const actor = context(permission);
        actor.merchant =
          mismatch === "merchant"
            ? { merchantId: other, mode: "test" }
            : { merchantId: id, mode: "live" };
        await expect(read(actor, id, new AbortController().signal)).rejects.toHaveProperty(
          "code",
          "forbidden",
        );
        expect(record).not.toHaveBeenCalled();
        expect(mocks.findActiveApiKeyByHash).not.toHaveBeenCalled();
      },
    );

    it("retains active-session and membership checks", async () => {
      expect(await read(session, id, new AbortController().signal)).toEqual(snapshot);
      expect(mocks.findActiveUserSessionById).toHaveBeenCalledTimes(1);
      expect(mocks.requireMerchantAccess).toHaveBeenCalledTimes(1);
      expect(mocks.findActiveApiKeyByHash).not.toHaveBeenCalled();
    });

    it("rejects a revoked browser session before reading", async () => {
      mocks.findActiveUserSessionById.mockResolvedValueOnce(undefined);
      await expect(read(session, id, new AbortController().signal)).rejects.toHaveProperty(
        "code",
        "unauthorized",
      );
      expect(record).not.toHaveBeenCalled();
    });

    it("does no credential or data reads after cancellation", async () => {
      const controller = new AbortController();
      controller.abort(new Error("fixture cancellation"));
      await expect(read(context(permission), id, controller.signal)).rejects.toThrow(
        "fixture cancellation",
      );
      expect(record).not.toHaveBeenCalled();
      expect(mocks.findActiveApiKeyByHash).not.toHaveBeenCalled();
    });
  },
);

describe("subscription invoice delegation", () => {
  function fixture() {
    const listInvoices = vi.fn(async (_context: unknown, _query: unknown) => ({
      items: [],
      nextCursor: null,
    }));
    const service = createSubscriptionInvoiceReadService({ db, listInvoices });
    return { service, listInvoices };
  }

  it("binds the path subscription after scoped authorization and delegates invoice pagination", async () => {
    active = { ...key, permissions: ["invoices:read"] };
    const actor = context("invoices:read");
    const f = fixture();
    const query = {
      limit: "10",
      status: "open",
    } as ListSubscriptionInvoicesQuery;
    expect(await f.service.invoices(actor, id, query)).toEqual({ items: [], nextCursor: null });
    expect(mocks.findSubscriptionById).toHaveBeenCalledWith(db, {
      merchant_id: id,
      mode: "test",
      subscription_id: id,
    });
    expect(f.listInvoices).toHaveBeenCalledExactlyOnceWith(actor, {
      limit: "10",
      status: "open",
      subscriptionId: id,
    });
  });

  it("requires invoice access rather than a subscription-only grant", async () => {
    active = { ...key, permissions: ["subscriptions:read"] };
    const f = fixture();
    await expect(f.service.invoices(context("subscriptions:read"), id, {})).rejects.toHaveProperty(
      "code",
      "unauthorized",
    );
    expect(mocks.findSubscriptionById).not.toHaveBeenCalled();
    expect(f.listInvoices).not.toHaveBeenCalled();
  });

  it("rejects missing scoped subscriptions before listing invoices", async () => {
    active = { ...key, permissions: ["invoices:read"] };
    mocks.findSubscriptionById.mockResolvedValueOnce(undefined);
    const f = fixture();
    await expect(f.service.invoices(context("invoices:read"), other, {})).rejects.toHaveProperty(
      "code",
      "not_found",
    );
    expect(f.listInvoices).not.toHaveBeenCalled();
  });

  it("rejects malformed identifiers and query bounds", async () => {
    active = { ...key, permissions: ["invoices:read"] };
    const f = fixture();
    await expect(
      f.service.invoices(context("invoices:read"), "invalid", {}),
    ).rejects.toHaveProperty("code", "validation_error");
    await expect(
      f.service.invoices(context("invoices:read"), id, { limit: "0" }),
    ).rejects.toHaveProperty("code", "validation_error");
    expect(f.listInvoices).not.toHaveBeenCalled();
  });

  it("rejects attempts to override the path subscription through query parameters", async () => {
    active = { ...key, permissions: ["invoices:read"] };
    const f = fixture();
    await expect(
      f.service.invoices(context("invoices:read"), id, {
        limit: "10",
        subscriptionId: other,
      } as ListSubscriptionInvoicesQuery),
    ).rejects.toHaveProperty("code", "validation_error");
    expect(f.listInvoices).not.toHaveBeenCalled();
  });

  it("propagates a fresh authorization denial from the existing invoice reader", async () => {
    active = { ...key, permissions: ["invoices:read"] };
    const f = fixture();
    f.listInvoices.mockRejectedValueOnce(
      Object.assign(new Error("Revoked"), { code: "unauthorized" }),
    );
    await expect(f.service.invoices(context("invoices:read"), id, {})).rejects.toHaveProperty(
      "code",
      "unauthorized",
    );
  });
});
