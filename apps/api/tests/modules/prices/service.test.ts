import type { ChangePriceStatusBody, CreatePriceBody, UpdatePriceBody } from "@software/contract";
import type { DatabaseClient, MerchantForUser, Price, User } from "@software/db";
import { PriceError } from "@software/db";
import type { CacheStore } from "@software/infra";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IdempotencyPayload } from "../../../src/idempotency/index.js";
import type { AuthContext } from "../../../src/middleware/index.js";
import { createPricesService, type PricesService } from "../../../src/modules/prices/index.js";
import { at, id, price, responseFor, scope, target, testCache } from "./helpers.js";

interface StoredRequest {
  hash: string;
  code: number | null;
  body: IdempotencyPayload;
}

const mocks = vi.hoisted(() => ({
  depth: 0,
  boundaries: [] as string[],
  records: new Map<string, StoredRequest>(),
  commitError: undefined as Error | undefined,
  findUserById: vi.fn(),
  findMerchantForUser: vi.fn(),
  lockUserForAuthorization: vi.fn(),
  lockMerchantById: vi.fn(),
  findMerchantMember: vi.fn(),
  findPriceById: vi.fn(),
  findPlanById: vi.fn(),
  findProductById: vi.fn(),
  listPrices: vi.fn(),
  createPrice: vi.fn(),
  updatePrice: vi.fn(),
  changePriceStatus: vi.fn(),
  beginIdempotentRequest: vi.fn(),
  completeIdempotentRequest: vi.fn(),
}));

vi.mock("@software/db", async (original) => ({
  ...(await original<typeof import("@software/db")>()),
  ...Object.fromEntries(Object.entries(mocks).filter(([, value]) => typeof value === "function")),
  withTransaction: async (_db: unknown, work: (trx: unknown) => Promise<unknown>) => {
    const records = new Map([...mocks.records].map(([key, value]) => [key, { ...value }]));
    mocks.depth++;
    try {
      const result = await work({});
      if (mocks.commitError) throw mocks.commitError;
      mocks.depth--;
      mocks.boundaries.push("committed");
      return result;
    } catch (error) {
      mocks.depth--;
      mocks.records.clear();
      for (const [key, value] of records) mocks.records.set(key, value);
      mocks.boundaries.push("rejected");
      throw error;
    }
  },
}));

const user: User = {
  id: id(10),
  email: "owner@example.invalid",
  full_name: "Owner",
  phone: null,
  preferred_lang: "fr",
  email_verified_at: at,
  disabled_at: null,
  password_changed_at: null,
  created_at: at,
  updated_at: at,
};
const merchant: MerchantForUser = {
  id: scope.merchant_id,
  type: "auto_entrepreneur",
  status: "approved",
  legal_name: "Fixture merchant",
  display_name: "Fixture shop",
  ice: null,
  identifiant_fiscal: null,
  vat_status: "unknown",
  vat_exemption_reason: null,
  vat_exemption_reference: null,
  rc_number: null,
  ae_number: "AE-FIXTURE",
  activity: null,
  city: null,
  logo_url: null,
  approved_at: at,
  created_at: at,
  updated_at: at,
  membership_role: "owner",
};
const context: AuthContext = {
  principal: {
    kind: "session",
    user,
    session: {
      id: id(11),
      user_id: user.id,
      created_at: at,
      last_seen_at: at,
      idle_expires_at: new Date(at.getTime() + 60_000),
      expires_at: new Date(at.getTime() + 120_000),
      revoked_at: null,
    },
  },
  merchant: { merchantId: scope.merchant_id, mode: scope.mode },
};
const db = {} as DatabaseClient;
const operations = [
  {
    name: "create",
    invoke: (service: PricesService) =>
      service.create(
        context,
        scope.product_id,
        {
          currency: "MAD",
          unitAmountMinor: "9007199254740993",
          pricingType: "recurring",
          billingInterval: "month",
          intervalCount: 1,
          planId: id(30),
        } satisfies CreatePriceBody,
        "price-write-1",
      ),
  },
  {
    name: "update",
    invoke: (service: PricesService) =>
      service.update(
        context,
        scope.product_id,
        target.price_id,
        { metadata: { revision: "updated" } } satisfies UpdatePriceBody,
        "price-write-1",
      ),
  },
  {
    name: "changeStatus",
    invoke: (service: PricesService) =>
      service.changeStatus(
        context,
        scope.product_id,
        target.price_id,
        { active: false } satisfies ChangePriceStatusBody,
        "price-write-1",
      ),
  },
] as const;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.depth = 0;
  mocks.boundaries.length = 0;
  mocks.records.clear();
  mocks.commitError = undefined;
  mocks.findUserById.mockResolvedValue(user);
  mocks.findMerchantForUser.mockResolvedValue(merchant);
  mocks.lockUserForAuthorization.mockResolvedValue(user);
  mocks.lockMerchantById.mockResolvedValue(merchant);
  mocks.findMerchantMember.mockResolvedValue({
    merchant_id: merchant.id,
    user_id: user.id,
    role: "owner",
    created_at: at,
  });
  mocks.findPriceById.mockResolvedValue(price);
  mocks.findPlanById.mockResolvedValue({ id: id(30), ...scope });
  mocks.findProductById.mockResolvedValue({ id: scope.product_id });
  mocks.listPrices.mockResolvedValue({ items: [price], next_cursor: null });
  mocks.createPrice.mockResolvedValue({ ...price, id: id(3), metadata: { revision: "created" } });
  mocks.updatePrice.mockResolvedValue({ ...price, metadata: { revision: "updated" } });
  mocks.changePriceStatus.mockResolvedValue({ ...price, active: false });
  mocks.beginIdempotentRequest.mockImplementation(async (_trx, input) => {
    const previous = mocks.records.get(input.idempotency_key);
    if (previous) {
      if (previous.hash !== input.request_hash) return { state: "mismatch" };
      return previous.code === null
        ? { state: "in_progress" }
        : { state: "replay", response_code: previous.code, response_body: previous.body };
    }
    mocks.records.set(input.idempotency_key, { hash: input.request_hash, code: null, body: null });
    return { state: "started", recovered: false, lock_token: "synthetic-lock" };
  });
  mocks.completeIdempotentRequest.mockImplementation(async (_trx, input) => {
    const record = mocks.records.get(input.idempotency_key);
    if (!record) return false;
    record.code = input.response_code;
    record.body = input.response_body;
    return true;
  });
});

describe("price service caching with mocked repositories and transactions", () => {
  it("rechecks authorization for cached details and pages", async () => {
    const service = createPricesService({ db, cache: testCache() });
    await service.get(context, scope.product_id, target.price_id);
    await service.get(context, scope.product_id, target.price_id);
    await service.list(context, scope.product_id, {});
    await service.list(context, scope.product_id, {});
    expect(mocks.findPriceById).toHaveBeenCalledTimes(1);
    expect(mocks.listPrices).toHaveBeenCalledTimes(1);
    expect(mocks.findUserById).toHaveBeenCalledTimes(4);
    expect(mocks.findMerchantForUser).toHaveBeenCalledTimes(4);
    expect(mocks.findProductById).toHaveBeenCalledTimes(4);
    expect(mocks.findProductById).toHaveBeenCalledWith(db, scope);
  });

  it.each([scope.product_id, id(9)])(
    "checks the parent %s before using a warm price cache",
    async (productId) => {
      const cache = testCache();
      const service = createPricesService({ db, cache });
      await service.get(context, scope.product_id, target.price_id);
      await service.list(context, scope.product_id, {});
      const readCache = vi.spyOn(cache, "getOrLoad");
      mocks.findProductById.mockResolvedValue(undefined);
      await expect(service.get(context, productId, target.price_id)).rejects.toHaveProperty(
        "code",
        "not_found",
      );
      await expect(service.list(context, productId, {})).rejects.toHaveProperty(
        "code",
        "not_found",
      );
      expect(mocks.findProductById).toHaveBeenLastCalledWith(db, {
        ...scope,
        product_id: productId,
      });
      expect(readCache).not.toHaveBeenCalled();
      expect(mocks.findPriceById).toHaveBeenCalledTimes(1);
      expect(mocks.listPrices).toHaveBeenCalledTimes(1);
    },
  );

  it.each(["product_inactive", "plan_inactive"] as const)(
    "checks database reactivation eligibility for %s with a warm price cache",
    async (reason) => {
      const cache = testCache();
      const service = createPricesService({ db, cache });
      await service.get(context, scope.product_id, target.price_id);
      const writes = vi.spyOn(cache, "set");
      mocks.changePriceStatus.mockRejectedValue(new PriceError(reason));
      await expect(
        service.changeStatus(
          context,
          scope.product_id,
          target.price_id,
          { active: true },
          "reactivate-price",
        ),
      ).rejects.toHaveProperty("code", "conflict");
      expect(mocks.changePriceStatus).toHaveBeenCalledTimes(1);
      expect(writes).not.toHaveBeenCalled();
    },
  );

  it.each(["disabled", "removed", "unverified"] as const)(
    "rejects %s access to warm cache entries",
    async (kind) => {
      const cache = testCache();
      const service = createPricesService({ db, cache });
      await service.get(context, scope.product_id, target.price_id);
      await service.list(context, scope.product_id, {});
      const readCache = vi.spyOn(cache, "getOrLoad");
      if (kind === "disabled") mocks.findUserById.mockResolvedValue({ ...user, disabled_at: at });
      if (kind === "removed") mocks.findMerchantForUser.mockResolvedValue(undefined);
      if (kind === "unverified")
        mocks.findUserById.mockResolvedValue({ ...user, email_verified_at: null });
      await expect(service.get(context, scope.product_id, target.price_id)).rejects.toHaveProperty(
        "code",
      );
      await expect(service.list(context, scope.product_id, {})).rejects.toHaveProperty("code");
      expect(readCache).not.toHaveBeenCalled();
      expect(mocks.findPriceById).toHaveBeenCalledTimes(1);
      expect(mocks.listPrices).toHaveBeenCalledTimes(1);
    },
  );

  it("validates filters and cursor ownership before reading a cached page", async () => {
    const cache = testCache();
    const service = createPricesService({ db, cache });
    const query = { cursor: target.price_id };
    await service.list(context, scope.product_id, query);
    const readCache = vi.spyOn(cache, "getOrLoad");
    mocks.findPriceById.mockResolvedValue(undefined);
    await expect(service.list(context, scope.product_id, query)).rejects.toHaveProperty(
      "code",
      "validation_error",
    );
    await expect(service.list(context, scope.product_id, { limit: "0" })).rejects.toHaveProperty(
      "code",
      "validation_error",
    );
    expect(readCache).not.toHaveBeenCalled();
    expect(mocks.listPrices).toHaveBeenCalledTimes(1);
  });

  it("rechecks plan-filter ownership before using a warm filtered page", async () => {
    const cache = testCache();
    const service = createPricesService({ db, cache });
    const query = { planId: id(30).toUpperCase(), pricingType: "recurring" as const };
    await service.list(context, scope.product_id, query);
    await service.list(context, scope.product_id, query);
    expect(mocks.findPlanById).toHaveBeenCalledTimes(2);
    expect(mocks.findPlanById).toHaveBeenLastCalledWith(db, { ...scope, plan_id: id(30) });
    expect(mocks.listPrices).toHaveBeenCalledTimes(1);
    expect(mocks.listPrices).toHaveBeenCalledWith(db, {
      ...scope,
      limit: 50,
      plan_id: id(30),
      pricing_type: "recurring",
    });

    const readCache = vi.spyOn(cache, "getOrLoad");
    mocks.findPlanById.mockResolvedValue(undefined);
    await expect(service.list(context, scope.product_id, query)).rejects.toHaveProperty(
      "code",
      "validation_error",
    );
    expect(readCache).not.toHaveBeenCalled();
    expect(mocks.listPrices).toHaveBeenCalledTimes(1);
  });

  it.each(operations)(
    "invalidates details and pages after $name commits, including replay",
    async ({ invoke }) => {
      const cache = testCache();
      const service = createPricesService({ db, cache });
      await service.get(context, scope.product_id, target.price_id);
      await service.list(context, scope.product_id, {});
      const actualSet = cache.set.bind(cache);
      const writes = vi.spyOn(cache, "set").mockImplementation(async (...args) => {
        expect(mocks.depth).toBe(0);
        expect(mocks.boundaries.at(-1)).toBe("committed");
        return actualSet(...args);
      });
      const first = await invoke(service);
      expect(writes).toHaveBeenCalledTimes(1);
      expect(writes.mock.calls[0]?.[0]).toMatch(/:version$/);
      await service.get(context, scope.product_id, target.price_id);
      await service.list(context, scope.product_id, {});
      expect(mocks.findPriceById).toHaveBeenCalledTimes(2);
      expect(mocks.listPrices).toHaveBeenCalledTimes(2);
      writes.mockClear();
      expect(await invoke(service)).toEqual(first);
      expect(writes).toHaveBeenCalledTimes(1);
      await service.get(context, scope.product_id, target.price_id);
      await service.list(context, scope.product_id, {});
      expect(mocks.findPriceById).toHaveBeenCalledTimes(3);
      expect(mocks.listPrices).toHaveBeenCalledTimes(3);
    },
  );

  it("clears cached current data instead of populating an older replay response", async () => {
    const service = createPricesService({ db, cache: testCache() });
    const first = await operations[1].invoke(service);
    const newer: Price = { ...price, metadata: { revision: "newer" } };
    mocks.findPriceById.mockResolvedValue(newer);
    await service.get(context, scope.product_id, target.price_id);
    const replay = await operations[1].invoke(service);
    expect(replay).toEqual(first);
    expect(mocks.updatePrice).toHaveBeenCalledTimes(1);
    await expect(service.get(context, scope.product_id, target.price_id)).resolves.toEqual(
      responseFor({ metadata: { revision: "newer" } }),
    );
    expect(mocks.findPriceById).toHaveBeenCalledTimes(2);
  });

  it.each(["write", "commit", "authorization"] as const)(
    "keeps cache entries when $kind fails",
    async (kind) => {
      const cache = testCache();
      const service = createPricesService({ db, cache });
      await service.get(context, scope.product_id, target.price_id);
      await service.list(context, scope.product_id, {});
      const writes = vi.spyOn(cache, "set");
      const failure = new Error(`synthetic ${kind} failure`);
      if (kind === "write") mocks.updatePrice.mockRejectedValue(failure);
      if (kind === "commit") mocks.commitError = failure;
      if (kind === "authorization") mocks.lockUserForAuthorization.mockRejectedValue(failure);
      await expect(operations[1].invoke(service)).rejects.toBe(failure);
      expect(writes).not.toHaveBeenCalled();
      await service.get(context, scope.product_id, target.price_id);
      await service.list(context, scope.product_id, {});
      expect(mocks.findPriceById).toHaveBeenCalledTimes(1);
      expect(mocks.listPrices).toHaveBeenCalledTimes(1);
    },
  );

  it.each(["removed", "demoted"] as const)(
    "reauthorizes %s access before replay and invalidation",
    async (kind) => {
      const cache = testCache();
      const service = createPricesService({ db, cache });
      await operations[1].invoke(service);
      mocks.findMerchantMember.mockResolvedValue(
        kind === "removed"
          ? undefined
          : {
              merchant_id: merchant.id,
              user_id: user.id,
              role: "viewer",
              created_at: at,
            },
      );
      const writes = vi.spyOn(cache, "set");
      const claims = mocks.beginIdempotentRequest.mock.calls.length;
      await expect(operations[1].invoke(service)).rejects.toHaveProperty(
        "code",
        kind === "removed" ? "not_found" : "forbidden",
      );
      expect(mocks.beginIdempotentRequest).toHaveBeenCalledTimes(claims);
      expect(writes).not.toHaveBeenCalled();
    },
  );

  it("supports callers without a cache", async () => {
    const service = createPricesService({ db });
    await service.get(context, scope.product_id, target.price_id);
    await service.get(context, scope.product_id, target.price_id);
    await service.list(context, scope.product_id, {});
    await service.list(context, scope.product_id, {});
    await operations[0].invoke(service);
    expect(mocks.findPriceById).toHaveBeenCalledTimes(2);
    expect(mocks.listPrices).toHaveBeenCalledTimes(2);
  });

  it("returns successful reads and committed writes during a cache outage", async () => {
    const unavailable = async (): Promise<never> => {
      throw new Error("synthetic cache outage");
    };
    const store: CacheStore = {
      kind: "unavailable",
      get: unavailable,
      set: unavailable,
      delete: unavailable,
    };
    const service = createPricesService({ db, cache: testCache(store) });
    await expect(service.get(context, scope.product_id, target.price_id)).resolves.toEqual(
      responseFor(),
    );
    await expect(service.list(context, scope.product_id, {})).resolves.toEqual({
      items: [responseFor().price],
      nextCursor: null,
    });
    await expect(operations[1].invoke(service)).resolves.toHaveProperty(
      "price.metadata.revision",
      "updated",
    );
    expect(mocks.boundaries).toEqual(["committed"]);
  });
});
