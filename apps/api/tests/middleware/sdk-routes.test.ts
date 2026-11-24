import {
  type ApiKeyPermission,
  customersContract,
  type HttpContract,
  invoicesContract,
  plansContract,
  pricesContract,
  productsContract,
  subscriptionsContract,
  taxRatesContract,
} from "@atlas/contract";
import { ApiKeyHasher } from "@atlas/crypto";
import type { ApiKey, DatabaseClient } from "@atlas/db";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import Fastify from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { registerMiddleware } from "../../src/middleware/index.js";
import { type CustomersService, customersRoutes } from "../../src/modules/customers/index.js";
import { type InvoicesService, invoicesRoutes } from "../../src/modules/invoices/index.js";
import { type PlansService, plansRoutes } from "../../src/modules/plans/index.js";
import { type PricesService, pricesRoutes } from "../../src/modules/prices/index.js";
import { type ProductsService, productsRoutes } from "../../src/modules/products/index.js";
import {
  type SubscriptionsService,
  subscriptionsRoutes,
} from "../../src/modules/subscriptions/index.js";
import { type TaxRatesService, taxRatesRoutes } from "../../src/modules/tax-rates/index.js";
import { apiErrorHandler, configureValidation } from "../../src/plugins/index.js";

const mocks = vi.hoisted(() => ({ findKey: vi.fn(), touchKey: vi.fn() }));
vi.mock("@atlas/db", async (original) => ({
  ...(await original<typeof import("@atlas/db")>()),
  findActiveApiKeyByHash: mocks.findKey,
  touchApiKey: mocks.touchKey,
  withTransaction: async (_db: unknown, work: (trx: unknown) => Promise<unknown>) => work({}),
}));

const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const other = "aaaaaaaa-aaaa-4aaa-8aaa-000000000002";
const at = new Date("2026-11-01T00:00:00Z");
const hasher = new ApiKeyHasher(Buffer.alloc(32, 7));
const token = hasher.generate("sk").key;
const key: ApiKey = {
  id,
  merchant_id: id,
  prefix: "sk_test_fixture1",
  label: "SDK fixture",
  permissions: [],
  created_at: at,
  last_used_at: null,
  expires_at: new Date("2099-01-01"),
  revoked_at: null,
};
let active: ApiKey | undefined;
const probe = vi.fn();
const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();

const groups: Array<[string, Record<string, HttpContract>]> = [
  ["customers", customersContract],
  ["products", productsContract],
  ["prices", pricesContract],
  ["plans", plansContract],
  ["invoices", invoicesContract],
  ["subscriptions", subscriptionsContract],
  ["tax_rates", taxRatesContract],
];
const cases = groups.flatMap(([resource, routes]) =>
  Object.entries(routes).map(([operation, route]) => ({
    resource,
    operation,
    route,
    permission: (operation === "payments"
      ? "payments:read"
      : operation === "invoices"
        ? "invoices:read"
        : `${resource}:${route.method === "GET" ? "read" : "write"}`) as ApiKeyPermission,
  })),
);

beforeAll(async () => {
  configureValidation(app);
  app.setErrorHandler(apiErrorHandler);
  registerMiddleware(app, {
    db: {} as DatabaseClient,
    sessions: { authenticate: vi.fn() },
    apiKeyHasher: hasher,
    merchantRateLimit: async () => {},
    apiKeyRateLimit: async () => {},
    rateLimit: async () => {},
  });
  // Probe route access after the real authentication hook, before body validation
  // and business handlers. Service authorization has separate regression coverage.
  app.addHook("preValidation", async (request, reply) => {
    if (request.is404) return;
    probe();
    return reply.code(204).send();
  });
  await app.register(customersRoutes, { service: {} as CustomersService });
  await app.register(productsRoutes, { service: {} as ProductsService });
  await app.register(pricesRoutes, { service: {} as PricesService });
  await app.register(plansRoutes, { service: {} as PlansService });
  await app.register(invoicesRoutes, { service: {} as InvoicesService });
  await app.register(subscriptionsRoutes, { service: {} as SubscriptionsService });
  await app.register(taxRatesRoutes, { service: {} as TaxRatesService });
  await app.ready();
});
afterAll(() => app.close());
beforeEach(() => {
  vi.clearAllMocks();
  active = { ...key, permissions: [] };
  mocks.findKey.mockImplementation(
    async (
      _db: unknown,
      input: {
        key_hash: string;
        required_permission: ApiKeyPermission;
      },
    ) =>
      active &&
      input.key_hash === hasher.hash(token) &&
      active.permissions.includes(input.required_permission)
        ? active
        : undefined,
  );
  mocks.touchKey.mockImplementation(async () => active);
});

function url(route: HttpContract, merchant = id) {
  return route.url.replace(/:([A-Za-z]+)/g, (_match, name: string) =>
    name === "merchantId" ? merchant : id,
  );
}
function request(route: HttpContract, merchant = id) {
  return app.inject({
    method: route.method,
    url: url(route, merchant),
    headers: { authorization: `Bearer ${token}`, "idempotency-key": "sdk-access-fixture" },
  });
}

describe("registered SDK route access", () => {
  it.each(cases)(
    "accepts the explicit $permission grant for $resource.$operation",
    async ({ route, permission }) => {
      active = { ...key, permissions: [permission] };
      expect((await request(route)).statusCode).toBe(204);
      expect(probe).toHaveBeenCalledTimes(1);
      expect(mocks.findKey).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ required_permission: permission }),
      );
      expect(route.schema.security).toContainEqual({ merchantApiKey: [] });
    },
  );

  it.each(cases)(
    "rejects the opposite grant for $resource.$operation",
    async ({ route, permission }) => {
      const opposite = permission.replace(
        /:(read|write)$/,
        permission.endsWith(":read") ? ":write" : ":read",
      ) as ApiKeyPermission;
      active = { ...key, permissions: [opposite] };
      expect((await request(route)).statusCode).toBe(401);
      expect(probe).not.toHaveBeenCalled();
      expect(mocks.touchKey).not.toHaveBeenCalled();
    },
  );

  it.each(cases)(
    "rejects another merchant for $resource.$operation",
    async ({ route, permission }) => {
      active = { ...key, permissions: [permission] };
      expect((await request(route, other)).statusCode).toBe(401);
      expect(probe).not.toHaveBeenCalled();
      expect(mocks.touchKey).not.toHaveBeenCalled();
    },
  );

  it.each(cases)(
    "does not expose the removed mode path for $resource.$operation",
    async ({ route, permission }) => {
      active = { ...key, permissions: [permission] };
      expect(
        (
          await app.inject({
            method: route.method,
            url: url(route).replace(`/merchants/${id}/`, `/merchants/${id}/live/`),
            headers: { authorization: `Bearer ${token}`, "idempotency-key": "sdk-access-fixture" },
          })
        ).statusCode,
      ).toBe(404);
      expect(probe).not.toHaveBeenCalled();
    },
  );

  it.each([
    { route: customersContract.payments, parent: "customers:read" },
    { route: invoicesContract.payments, parent: "invoices:read" },
    { route: subscriptionsContract.invoices, parent: "subscriptions:read" },
  ] as const)(
    "rejects $parent for a nested route returning another resource",
    async ({ route, parent }) => {
      active = { ...key, permissions: [parent] };
      expect((await request(route)).statusCode).toBe(401);
      expect(probe).not.toHaveBeenCalled();
    },
  );

  it("rejects revocation between lookup and final authorization", async () => {
    active = { ...key, permissions: ["invoices:write"] };
    mocks.touchKey.mockResolvedValueOnce(undefined);
    expect((await request(invoicesContract.finalize)).statusCode).toBe(401);
    expect(probe).not.toHaveBeenCalled();
  });
});
