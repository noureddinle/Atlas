import type {
  ChangeProductStatusBody,
  CreateProductBody,
  UpdateProductBody,
} from "@atlas/contract";
import type { ApiKey, DatabaseClient, MerchantForUser, Product, User } from "@atlas/db";
import type { CacheStore } from "@atlas/infra";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IdempotencyPayload } from "../../../src/idempotency/index.js";
import type { AuthContext } from "../../../src/modules/auth/identity/index.js";
import {
  createProductsService,
  type ProductsService,
} from "../../../src/modules/products/index.js";
import { at, id, product, responseFor, scope, target, testCache } from "./helpers.js";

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
  findActiveApiKeyByHash: vi.fn(),
  lockActiveApiKeyByHash: vi.fn(),
  findMerchantForUser: vi.fn(),
  lockUserForAuthorization: vi.fn(),
  lockMerchantById: vi.fn(),
  findMerchantMember: vi.fn(),
  findProductById: vi.fn(),
  listProducts: vi.fn(),
  createProduct: vi.fn(),
  updateProduct: vi.fn(),
  changeProductStatus: vi.fn(),
  beginIdempotentRequest: vi.fn(),
  completeIdempotentRequest: vi.fn(),
}));

vi.mock("@atlas/db", async (original) => ({
  ...(await original<typeof import("@atlas/db")>()),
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
const sdkKey: ApiKey = {
  id: id(20),
  merchant_id: scope.merchant_id,
  mode: scope.mode,
  prefix: "sk_test_fixture1",
  label: "SDK product key",
  permissions: ["products:read", "products:write"],
  created_at: at,
  last_used_at: null,
  expires_at: new Date("2099-01-01"),
  revoked_at: null,
};
const sdkContext: AuthContext = {
  principal: { kind: "api_key", apiKey: sdkKey, keyHash: "a".repeat(64) },
  merchant: { merchantId: scope.merchant_id, mode: scope.mode },
};
const db = {} as DatabaseClient;
const operations = [
  {
    name: "create",
    invoke: (service: ProductsService) =>
      service.create(
        context,
        { name: "New product" } satisfies CreateProductBody,
        "product-write-1",
      ),
  },
  {
    name: "update",
    invoke: (service: ProductsService) =>
      service.update(
        context,
        target.product_id,
        { name: "Updated product" } satisfies UpdateProductBody,
        "product-write-1",
      ),
  },
  {
    name: "changeStatus",
    invoke: (service: ProductsService) =>
      service.changeStatus(
        context,
        target.product_id,
        { active: false } satisfies ChangeProductStatusBody,
        "product-write-1",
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
  mocks.findActiveApiKeyByHash.mockResolvedValue(sdkKey);
  mocks.lockActiveApiKeyByHash.mockResolvedValue(sdkKey);
  mocks.findMerchantForUser.mockResolvedValue(merchant);
  mocks.lockUserForAuthorization.mockResolvedValue(user);
  mocks.lockMerchantById.mockResolvedValue(merchant);
  mocks.findMerchantMember.mockResolvedValue({
    merchant_id: merchant.id,
    user_id: user.id,
    role: "owner",
    created_at: at,
  });
  mocks.findProductById.mockResolvedValue(product);
  mocks.listProducts.mockResolvedValue({ items: [product], next_cursor: null });
  mocks.createProduct.mockResolvedValue({ ...product, id: id(3), name: "New product" });
  mocks.updateProduct.mockResolvedValue({ ...product, name: "Updated product" });
  mocks.changeProductStatus.mockResolvedValue({ ...product, active: false });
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

describe("product service caching with mocked repositories and transactions", () => {
  it("rechecks authorization for cached details and pages", async () => {
    const service = createProductsService({ db, cache: testCache() });
    await service.get(context, target.product_id);
    await service.get(context, target.product_id);
    await service.list(context, {});
    await service.list(context, {});
    expect(mocks.findProductById).toHaveBeenCalledTimes(1);
    expect(mocks.listProducts).toHaveBeenCalledTimes(1);
    expect(mocks.findUserById).toHaveBeenCalledTimes(4);
    expect(mocks.findMerchantForUser).toHaveBeenCalledTimes(4);
  });

  it.each(["disabled", "removed", "unverified"] as const)(
    "rejects %s access to warm cache entries",
    async (kind) => {
      const cache = testCache();
      const service = createProductsService({ db, cache });
      await service.get(context, target.product_id);
      await service.list(context, {});
      const readCache = vi.spyOn(cache, "getOrLoad");
      if (kind === "disabled") mocks.findUserById.mockResolvedValue({ ...user, disabled_at: at });
      if (kind === "removed") mocks.findMerchantForUser.mockResolvedValue(undefined);
      if (kind === "unverified")
        mocks.findUserById.mockResolvedValue({ ...user, email_verified_at: null });
      await expect(service.get(context, target.product_id)).rejects.toHaveProperty("code");
      await expect(service.list(context, {})).rejects.toHaveProperty("code");
      expect(readCache).not.toHaveBeenCalled();
      expect(mocks.findProductById).toHaveBeenCalledTimes(1);
      expect(mocks.listProducts).toHaveBeenCalledTimes(1);
    },
  );

  it("validates filters and cursor ownership before reading a cached page", async () => {
    const cache = testCache();
    const service = createProductsService({ db, cache });
    const query = { cursor: target.product_id };
    await service.list(context, query);
    const readCache = vi.spyOn(cache, "getOrLoad");
    mocks.findProductById.mockResolvedValue(undefined);
    await expect(service.list(context, query)).rejects.toHaveProperty("code", "validation_error");
    await expect(service.list(context, { limit: "0" })).rejects.toHaveProperty(
      "code",
      "validation_error",
    );
    expect(readCache).not.toHaveBeenCalled();
    expect(mocks.listProducts).toHaveBeenCalledTimes(1);
  });

  it.each(operations)(
    "invalidates details and pages after $name commits, including replay",
    async ({ invoke }) => {
      const cache = testCache();
      const service = createProductsService({ db, cache });
      await service.get(context, target.product_id);
      await service.list(context, {});
      const actualSet = cache.set.bind(cache);
      const writes = vi.spyOn(cache, "set").mockImplementation(async (...args) => {
        expect(mocks.depth).toBe(0);
        expect(mocks.boundaries.at(-1)).toBe("committed");
        return actualSet(...args);
      });
      const first = await invoke(service);
      expect(writes).toHaveBeenCalledTimes(1);
      expect(writes.mock.calls[0]?.[0]).toMatch(/:version$/);
      await service.get(context, target.product_id);
      await service.list(context, {});
      expect(mocks.findProductById).toHaveBeenCalledTimes(2);
      expect(mocks.listProducts).toHaveBeenCalledTimes(2);
      writes.mockClear();
      expect(await invoke(service)).toEqual(first);
      expect(writes).toHaveBeenCalledTimes(1);
      await service.get(context, target.product_id);
      await service.list(context, {});
      expect(mocks.findProductById).toHaveBeenCalledTimes(3);
      expect(mocks.listProducts).toHaveBeenCalledTimes(3);
    },
  );

  it("clears cached current data instead of populating an older replay response", async () => {
    const service = createProductsService({ db, cache: testCache() });
    const first = await operations[1].invoke(service);
    const newer: Product = { ...product, name: "Newer update" };
    mocks.findProductById.mockResolvedValue(newer);
    await service.get(context, target.product_id);
    const replay = await operations[1].invoke(service);
    expect(replay).toEqual(first);
    expect(mocks.updateProduct).toHaveBeenCalledTimes(1);
    await expect(service.get(context, target.product_id)).resolves.toEqual(
      responseFor({ name: "Newer update" }),
    );
    expect(mocks.findProductById).toHaveBeenCalledTimes(2);
  });

  it.each(["write", "commit", "authorization"] as const)(
    "keeps cache entries when $kind fails",
    async (kind) => {
      const cache = testCache();
      const service = createProductsService({ db, cache });
      await service.get(context, target.product_id);
      await service.list(context, {});
      const writes = vi.spyOn(cache, "set");
      const failure = new Error(`synthetic ${kind} failure`);
      if (kind === "write") mocks.updateProduct.mockRejectedValue(failure);
      if (kind === "commit") mocks.commitError = failure;
      if (kind === "authorization") mocks.lockUserForAuthorization.mockRejectedValue(failure);
      await expect(operations[1].invoke(service)).rejects.toBe(failure);
      expect(writes).not.toHaveBeenCalled();
      await service.get(context, target.product_id);
      await service.list(context, {});
      expect(mocks.findProductById).toHaveBeenCalledTimes(1);
      expect(mocks.listProducts).toHaveBeenCalledTimes(1);
    },
  );

  it.each(["removed", "demoted"] as const)(
    "reauthorizes %s access before replay and invalidation",
    async (kind) => {
      const cache = testCache();
      const service = createProductsService({ db, cache });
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
    const service = createProductsService({ db });
    await service.get(context, target.product_id);
    await service.get(context, target.product_id);
    await service.list(context, {});
    await service.list(context, {});
    await operations[0].invoke(service);
    expect(mocks.findProductById).toHaveBeenCalledTimes(2);
    expect(mocks.listProducts).toHaveBeenCalledTimes(2);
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
    const service = createProductsService({ db, cache: testCache(store) });
    await expect(service.get(context, target.product_id)).resolves.toEqual(responseFor());
    await expect(service.list(context, {})).resolves.toEqual({
      items: [responseFor().product],
      nextCursor: null,
    });
    await expect(operations[1].invoke(service)).resolves.toHaveProperty(
      "product.name",
      "Updated product",
    );
    expect(mocks.boundaries).toEqual(["committed"]);
  });
});

describe("SDK product authorization", () => {
  it("rejects a revoked API key before returning cached product details", async () => {
    const service = createProductsService({ db, cache: testCache() });
    await service.get(sdkContext, target.product_id);
    mocks.findActiveApiKeyByHash.mockResolvedValueOnce(undefined);
    await expect(service.get(sdkContext, target.product_id)).rejects.toHaveProperty(
      "code",
      "unauthorized",
    );
    expect(mocks.findProductById).toHaveBeenCalledTimes(1);
    expect(mocks.findActiveApiKeyByHash).toHaveBeenCalledTimes(2);
  });

  it("rechecks a write grant under lock before an idempotent replay", async () => {
    const service = createProductsService({ db, cache: testCache() });
    const body = { name: "Updated product" };
    await service.update(sdkContext, target.product_id, body, "sdk-product-update");
    mocks.lockActiveApiKeyByHash.mockResolvedValueOnce(undefined);
    await expect(
      service.update(sdkContext, target.product_id, body, "sdk-product-update"),
    ).rejects.toHaveProperty("code", "unauthorized");
    expect(mocks.updateProduct).toHaveBeenCalledTimes(1);
    expect(mocks.lockActiveApiKeyByHash).toHaveBeenCalledTimes(2);
  });
});
