import { randomUUID } from "node:crypto";
import { getConfig } from "@atlas/config";
import {
  type ApiKeyPermission,
  EarmarkListResponseSchema,
  EarmarkResponseSchema,
  type MemberRole,
  WalletBalanceResponseSchema,
} from "@atlas/contract";
import { type ApiKeyHasher, createSecretToken } from "@atlas/crypto";
import {
  createApiKey,
  findPlatformLedgerAccount,
  postLedgerTransaction,
  provisionWallet,
  revokeApiKey,
  withTransaction,
} from "@atlas/db";
import { MemoryRateLimiter } from "@atlas/infra";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../../src/app/index.js";
import { createIsolatedPostgres } from "../../support/postgres.js";

const adminUrl = process.env.EARMARKS_TEST_ADMIN_DATABASE_URL;
const actor = { kind: "system", name: "api" } as const;

vi.mock("../../../src/bootstrap/index.js", async (original) => {
  const actual = await original<typeof import("../../../src/bootstrap/index.js")>();
  return {
    ...actual,
    createApiJobQueue: vi.fn((...args: Parameters<typeof actual.createApiJobQueue>) => {
      const queue = actual.createApiJobQueue(...args);
      vi.spyOn(queue, "start").mockResolvedValue();
      vi.spyOn(queue, "stop").mockResolvedValue();
      vi.spyOn(queue, "send").mockRejectedValue(new Error("Earmarks must not enqueue work"));
      return queue;
    }),
  };
});

describe.skipIf(!adminUrl)("earmark HTTP with PostgreSQL and API authentication", () => {
  const postgres = createIsolatedPostgres(
    adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres",
    "earmarks_http",
  );
  const { db } = postgres;
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  let hasher: ApiKeyHasher;
  let providerId: number;

  beforeAll(async () => {
    await postgres.start();
    providerId = (
      await db
        .insertInto("payment_providers")
        .values({
          code: `earmarks_${randomUUID().replaceAll("-", "")}`,
          name: "Synthetic earmark fixture provider",
          active: true,
        })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    const limiter = () =>
      new MemoryRateLimiter({ rule: { capacity: 10_000, refillPerSecond: 10_000 } });
    app = await buildApp({
      db,
      logger: false,
      config: getConfig({
        DATABASE_URL: postgres.databaseUrl,
        AI_SERVICE_URL: "http://127.0.0.1:1",
        AI_SERVICE_SECRET: "synthetic-chat-internal-secret-value",
        CHAT_TOOL_SIGNING_KEY: "c".repeat(64),
        BLIND_INDEX_KEY: "d".repeat(64),
        ENCRYPTION_KEY: "a".repeat(64),
        CRYPTO_KEY_PROVIDER: "local",
        API_KEY_PEPPER: "b".repeat(64),
        WEB_ORIGIN: "https://web.example.invalid",
        NODE_ENV: "test",
        LOG_LEVEL: "silent",
      }),
      authRateLimiter: limiter(),
      callbackRateLimiter: limiter(),
      merchantRateLimiter: limiter(),
      apiKeyRateLimiter: limiter(),
      checkoutConfig: {
        CHECKOUT_PUBLIC_BASE_URL: "https://checkout.example.invalid/c/",
        API_PUBLIC_ORIGIN: "https://api.example.invalid",
      },
      paymentLinksConfig: { PAYMENT_LINK_PUBLIC_BASE_URL: "https://checkout.example.invalid/l/" },
      configureIntegrations(runtime) {
        hasher = runtime.crypto.apiKeyHasher;
        return {};
      },
    });
  }, 30_000);

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      await postgres.close();
    }
  }, 30_000);

  function api() {
    if (!app) throw new Error("The HTTP fixture has not started");
    return app;
  }

  async function credential(merchantId: string, permissions: readonly ApiKeyPermission[]) {
    const generated = hasher.generate("sk");
    const stored = await withTransaction(db, (trx) =>
      createApiKey(trx, {
        merchant_id: merchantId,
        key_hash: generated.hash,
        prefix: generated.prefix,
        label: "Earmark HTTP fixture",
        permissions,
        ttl_seconds: 3600,
      }),
    );
    if (!stored) throw new Error("Expected the fixture API key");
    return { token: generated.key, keyId: stored.id };
  }

  async function fixture() {
    const merchantId = randomUUID();
    await db
      .insertInto("merchants")
      .values({
        id: merchantId,
        type: "auto_entrepreneur",
        status: "approved",
        legal_name: "Earmark HTTP fixture",
        display_name: "Earmark HTTP fixture",
        ae_number: `AE-${merchantId}`,
      })
      .execute();
    const walletId = await withTransaction(db, async (trx) => {
      const scope = { merchant_id: merchantId, payment_provider_id: providerId };
      await trx
        .insertInto("provider_accounts")
        .values({
          ...scope,
          active: true,
          external_merchant_id: randomUUID(),
        })
        .execute();
      await trx
        .insertInto("merchant_verifications")
        .values({
          ...scope,
          method: "provider_kyc",
          status: "verified",
          level: "level_1",
          provider_reference: randomUUID(),
        })
        .execute();
      const wallet = await provisionWallet(trx, { ...scope, currency: "MAD" });
      const counter = await findPlatformLedgerAccount(trx, {
        currency: "MAD",
        account_type: "adjustments",
      });
      if (!wallet || !counter) throw new Error("Expected fixture ledger accounts");
      await postLedgerTransaction(trx, {
        merchant_id: merchantId,
        actor,
        type: "adjustment",
        idempotency_key: randomUUID(),
        reason: "test.synthetic_opening_balance",
        entries: [
          { account_id: counter.id, direction: "debit", amount_minor: 10_000n, currency: "MAD" },
          {
            account_id: wallet.accounts.available.id,
            direction: "credit",
            amount_minor: 10_000n,
            currency: "MAD",
          },
        ],
      });
      return wallet.wallet.id;
    });
    const key = await credential(merchantId, ["earmarks:read", "earmarks:write", "wallets:read"]);
    return { merchantId, walletId, ...key };
  }

  type Fixture = Awaited<ReturnType<typeof fixture>>;
  const url = (value: Fixture, suffix = "") =>
    `/v1/merchants/${value.merchantId}/earmarks${suffix}`;

  function request(
    value: Fixture,
    method: "GET" | "POST" | "PATCH",
    suffix = "",
    payload?: Record<string, unknown>,
    key = randomUUID(),
  ) {
    return api().inject({
      method,
      url: url(value, suffix),
      headers: { authorization: `Bearer ${value.token}`, "idempotency-key": key },
      ...(payload === undefined ? {} : { payload }),
    });
  }

  async function create(value: Fixture, extra: Record<string, unknown> = {}) {
    const response = await request(value, "POST", "", {
      walletId: value.walletId,
      name: "Taxes",
      amountMinor: "2500",
      ...extra,
    });
    expect(response.statusCode, response.body).toBe(201);
    return EarmarkResponseSchema.parse(response.json()).earmark;
  }

  async function session(value: Fixture, role: MemberRole) {
    const userId = randomUUID();
    await db
      .insertInto("users")
      .values({
        id: userId,
        email: `${userId}@example.invalid`,
        password_hash: "synthetic-unused",
        full_name: "Earmark HTTP fixture",
        email_verified_at: sql<Date>`statement_timestamp()`,
      })
      .execute();
    await db
      .insertInto("merchant_members")
      .values({ merchant_id: value.merchantId, user_id: userId, role })
      .execute();
    const secret = createSecretToken("session");
    await db
      .insertInto("auth_sessions")
      .values({
        user_id: userId,
        token_hash: Buffer.from(secret.hash, "hex"),
        idle_expires_at: sql<Date>`statement_timestamp() + interval '1 hour'`,
        expires_at: sql<Date>`statement_timestamp() + interval '2 hours'`,
      })
      .execute();
    return { ...value, token: secret.token, userId };
  }

  async function state(value: Fixture) {
    return {
      earmarks: await db
        .selectFrom("earmarks")
        .selectAll()
        .where("merchant_id", "=", value.merchantId)
        .orderBy("id")
        .execute(),
      history: await db
        .selectFrom("earmark_events")
        .selectAll()
        .where("merchant_id", "=", value.merchantId)
        .orderBy("id")
        .execute(),
      audits: await db
        .selectFrom("audit_logs")
        .select("id")
        .where("merchant_id", "=", value.merchantId)
        .orderBy("id")
        .execute(),
      keys: await db
        .selectFrom("idempotency_keys")
        .select("id")
        .where("merchant_id", "=", value.merchantId)
        .orderBy("id")
        .execute(),
    };
  }

  async function ledger(value: Fixture) {
    return {
      journals: await db
        .selectFrom("ledger_transactions")
        .select("id")
        .where("merchant_id", "=", value.merchantId)
        .orderBy("id")
        .execute(),
      entries: await db
        .selectFrom("ledger_entries")
        .innerJoin("ledger_transactions", "ledger_transactions.id", "ledger_entries.transaction_id")
        .select("ledger_entries.id")
        .where("ledger_transactions.merchant_id", "=", value.merchantId)
        .orderBy("ledger_entries.id")
        .execute(),
    };
  }

  async function balance(value: Fixture) {
    const response = await api().inject({
      method: "GET",
      url: `/v1/merchants/${value.merchantId}/wallets/${value.walletId}/balance`,
      headers: { authorization: `Bearer ${value.token}` },
    });
    expect(response.statusCode, response.body).toBe(200);
    return WalletBalanceResponseSchema.parse(response.json()).balance;
  }

  it("serves all five endpoints and updates balances without ledger movements", async () => {
    const value = await fixture();
    const before = await ledger(value);
    const row = await create(value, { name: " Taxes ", targetAmountMinor: "10000" });
    expect(row).toMatchObject({
      merchantId: value.merchantId,
      name: "Taxes",
      amountMinor: "2500",
      targetAmountMinor: "10000",
    });
    const found = await request(value, "GET", `/${row.id}`);
    expect(found.statusCode).toBe(200);
    expect(found.headers["cache-control"]).toBe("no-store");
    expect(EarmarkResponseSchema.parse(found.json()).earmark).toEqual(row);
    expect(EarmarkListResponseSchema.parse((await request(value, "GET")).json()).items).toEqual([
      row,
    ]);
    expect(await balance(value)).toMatchObject({
      availableMinor: "10000",
      earmarkedMinor: "2500",
      freeToPayOutMinor: "7500",
      earmarksOverallocated: false,
    });
    const updated = await request(value, "PATCH", `/${row.id}`, {
      amountMinor: "1700",
      targetAmountMinor: null,
    });
    expect(updated.statusCode, updated.body).toBe(200);
    expect(EarmarkResponseSchema.parse(updated.json()).earmark).toMatchObject({
      name: "Taxes",
      amountMinor: "1700",
      targetAmountMinor: null,
    });
    const archived = await request(value, "POST", `/${row.id}/archive`, {});
    expect(archived.statusCode, archived.body).toBe(200);
    expect(EarmarkResponseSchema.parse(archived.json()).earmark).toMatchObject({
      amountMinor: "1700",
      archivedAt: expect.any(String),
    });
    expect(await balance(value)).toMatchObject({ earmarkedMinor: "0", freeToPayOutMinor: "10000" });
    expect((await state(value)).history.map((event) => event.event_type)).toEqual([
      "created",
      "updated",
      "archived",
    ]);
    expect(await ledger(value)).toEqual(before);
  });

  it("allows and flags overallocation, then handles an exact zero allocation", async () => {
    const value = await fixture();
    const row = await create(value, { amountMinor: "15000" });
    expect(await balance(value)).toMatchObject({
      earmarkedMinor: "15000",
      freeToPayOutMinor: "0",
      earmarksOverallocated: true,
    });
    expect((await request(value, "PATCH", `/${row.id}`, { amountMinor: "0" })).statusCode).toBe(
      200,
    );
    expect(await balance(value)).toMatchObject({
      earmarkedMinor: "0",
      freeToPayOutMinor: "10000",
      earmarksOverallocated: false,
    });
  });

  it("round-trips BIGINT amounts without JSON number conversion", async () => {
    const value = await fixture();
    const row = await create(value, {
      amountMinor: "9007199254740993",
      targetAmountMinor: "9223372036854775807",
    });
    expect(row.amountMinor).toBe("9007199254740993");
    expect(row.targetAmountMinor).toBe("9223372036854775807");
    expect((await balance(value)).earmarkedMinor).toBe("9007199254740993");
  });

  it("serializes duplicate creates and rejects changed intent under their key", async () => {
    const value = await fixture();
    const key = randomUUID();
    const payload = { walletId: value.walletId, name: "Taxes", amountMinor: "100" };
    const results = await Promise.all([
      request(value, "POST", "", payload, key),
      request(value, "POST", "", payload, key),
    ]);
    expect(results.map((response) => response.statusCode)).toEqual([201, 201]);
    expect(results[0]?.json()).toEqual(results[1]?.json());
    expect((await state(value)).history).toHaveLength(1);
    const before = await state(value);
    const conflict = await request(value, "POST", "", { ...payload, amountMinor: "101" }, key);
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json()).toHaveProperty("error.code", "idempotency_conflict");
    expect(await state(value)).toEqual(before);
  });

  it("replays the accepted update without overwriting later changes and binds its resource path", async () => {
    const value = await fixture();
    const first = await create(value);
    const second = await create(value);
    const key = randomUUID();
    const accepted = await request(value, "PATCH", `/${first.id}`, { amountMinor: "100" }, key);
    expect(accepted.statusCode).toBe(200);
    expect((await request(value, "PATCH", `/${first.id}`, { amountMinor: "300" })).statusCode).toBe(
      200,
    );
    const before = await state(value);
    expect(
      (await request(value, "PATCH", `/${first.id}`, { amountMinor: "100" }, key)).json(),
    ).toEqual(accepted.json());
    expect(
      (await request(value, "PATCH", `/${second.id}`, { amountMinor: "100" }, key)).statusCode,
    ).toBe(409);
    expect(await state(value)).toEqual(before);
  });

  it("archives once across different keys and refuses subsequent amount changes", async () => {
    const value = await fixture();
    const row = await create(value);
    const first = await request(value, "POST", `/${row.id}/archive`, {});
    const second = await request(value, "POST", `/${row.id}/archive`, {});
    expect(first.statusCode).toBe(200);
    expect(second.json()).toEqual(first.json());
    expect((await state(value)).history).toHaveLength(2);
    const before = await state(value);
    expect((await request(value, "PATCH", `/${row.id}`, { amountMinor: "1" })).statusCode).toBe(
      409,
    );
    expect(await state(value)).toEqual(before);
  });

  it.each([
    { amountMinor: 100 },
    { amountMinor: "-1" },
    { amountMinor: "01" },
    { amountMinor: "9223372036854775808" },
    { targetAmountMinor: "0" },
    { targetAmountMinor: "9223372036854775808" },
    { name: "\n" },
    { merchantId: "client-controlled" },
  ])("rejects invalid create fields without persistence: %j", async (extra) => {
    const value = await fixture();
    const before = await state(value);
    expect(
      (
        await request(value, "POST", "", {
          walletId: value.walletId,
          name: "Taxes",
          amountMinor: "100",
          ...extra,
        })
      ).statusCode,
    ).toBe(400);
    expect(await state(value)).toEqual(before);
  });

  it("requires an idempotency header for mutations and rejects empty updates", async () => {
    const value = await fixture();
    const response = await api().inject({
      method: "POST",
      url: url(value),
      headers: { authorization: `Bearer ${value.token}` },
      payload: { walletId: value.walletId, name: "Taxes", amountMinor: "100" },
    });
    expect(response.statusCode).toBe(400);
    const row = await create(value);
    const before = await state(value);
    expect((await request(value, "PATCH", `/${row.id}`, {})).statusCode).toBe(400);
    expect(await state(value)).toEqual(before);
  });

  it("isolates resource IDs, wallet filters and cursors by merchant", async () => {
    const value = await fixture();
    const other = await fixture();
    const row = await create(other);
    expect((await request(value, "GET", `/${row.id}`)).statusCode).toBe(404);
    expect((await request(value, "PATCH", `/${row.id}`, { amountMinor: "1" })).statusCode).toBe(
      404,
    );
    expect((await request(value, "POST", `/${row.id}/archive`, {})).statusCode).toBe(404);
    expect(
      (
        await request(value, "POST", "", {
          walletId: other.walletId,
          name: "Taxes",
          amountMinor: "1",
        })
      ).statusCode,
    ).toBe(404);
    expect((await request(value, "GET", `?walletId=${other.walletId}`)).statusCode).toBe(404);
    expect((await request(value, "GET", `?cursor=${row.id}`)).statusCode).toBe(400);
    expect((await state(other)).history).toHaveLength(1);
  });

  it("enforces independent API-key grants for earmark reads and writes", async () => {
    const value = await fixture();
    const read = { ...value, ...(await credential(value.merchantId, ["earmarks:read"])) };
    const write = { ...value, ...(await credential(value.merchantId, ["earmarks:write"])) };
    const unrelated = { ...value, ...(await credential(value.merchantId, ["payouts:write"])) };
    expect((await request(read, "GET")).statusCode).toBe(200);
    expect(
      (
        await request(read, "POST", "", {
          walletId: value.walletId,
          name: "Taxes",
          amountMinor: "1",
        })
      ).statusCode,
    ).toBe(401);
    expect((await request(unrelated, "GET")).statusCode).toBe(401);
    await create(write);
    expect((await request(write, "GET")).statusCode).toBe(401);
  });

  it.each(["viewer", "developer"] as const)(
    "allows %s sessions to read but refuses mutations",
    async (role) => {
      const value = await fixture();
      const row = await create(value);
      const reader = await session(value, role);
      expect((await request(reader, "GET")).statusCode).toBe(200);
      expect((await request(reader, "GET", `/${row.id}`)).statusCode).toBe(200);
      expect(
        (
          await request(reader, "POST", "", {
            walletId: value.walletId,
            name: "Taxes",
            amountMinor: "1",
          })
        ).statusCode,
      ).toBe(403);
      expect((await request(reader, "PATCH", `/${row.id}`, { amountMinor: "1" })).statusCode).toBe(
        403,
      );
      expect((await request(reader, "POST", `/${row.id}/archive`, {})).statusCode).toBe(403);
    },
  );

  it("rechecks membership before replaying an accepted admin mutation", async () => {
    const value = await session(await fixture(), "admin");
    const key = randomUUID();
    const payload = { walletId: value.walletId, name: "Taxes", amountMinor: "100" };
    expect((await request(value, "POST", "", payload, key)).statusCode).toBe(201);
    await db
      .updateTable("merchant_members")
      .set({ role: "viewer" })
      .where("merchant_id", "=", value.merchantId)
      .where("user_id", "=", value.userId)
      .execute();
    const before = await state(value);
    expect((await request(value, "POST", "", payload, key)).statusCode).toBe(403);
    expect(await state(value)).toEqual(before);
  });

  it("refuses a revoked key before cached replay", async () => {
    const value = await fixture();
    const key = randomUUID();
    const payload = { walletId: value.walletId, name: "Taxes", amountMinor: "100" };
    expect((await request(value, "POST", "", payload, key)).statusCode).toBe(201);
    await withTransaction(db, (trx) =>
      revokeApiKey(trx, { merchant_id: value.merchantId, api_key_id: value.keyId }),
    );
    const before = await state(value);
    expect((await request(value, "POST", "", payload, key)).statusCode).toBe(401);
    expect(await state(value)).toEqual(before);
  });

  it("continues active pagination after its cursor earmark is archived", async () => {
    const value = await fixture();
    for (let index = 0; index < 5; index++) await create(value, { name: `Allocation ${index}` });
    const first = EarmarkListResponseSchema.parse(
      (await request(value, "GET", "?limit=2&archived=false")).json(),
    );
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).toBeTruthy();
    expect((await request(value, "POST", `/${first.nextCursor}/archive`, {})).statusCode).toBe(200);
    const next = await request(
      value,
      "GET",
      `?limit=100&archived=false&cursor=${first.nextCursor}`,
    );
    expect(next.statusCode).toBe(200);
    const page = EarmarkListResponseSchema.parse(next.json());
    expect(page.items).toHaveLength(3);
    expect(page.nextCursor).toBeNull();
    expect(
      page.items.every(
        (row) => row.archivedAt === null && !first.items.some((prior) => prior.id === row.id),
      ),
    ).toBe(true);
  });

  it("rolls back the row, snapshot and idempotent response if audit persistence fails", async () => {
    const value = await fixture();
    const before = await state(value);
    await sql`ALTER TABLE public.audit_logs ADD CONSTRAINT earmark_http_audit_failure_fixture CHECK (action <> 'earmark.created') NOT VALID`.execute(
      db,
    );
    try {
      const response = await request(value, "POST", "", {
        walletId: value.walletId,
        name: "Taxes",
        amountMinor: "100",
      });
      expect(response.statusCode).toBe(500);
      expect(await state(value)).toEqual(before);
    } finally {
      await sql`ALTER TABLE public.audit_logs DROP CONSTRAINT earmark_http_audit_failure_fixture`.execute(
        db,
      );
    }
  });

  it("rejects unauthenticated access", async () => {
    const value = await fixture();
    expect((await api().inject({ method: "GET", url: url(value) })).statusCode).toBe(401);
  });
});
