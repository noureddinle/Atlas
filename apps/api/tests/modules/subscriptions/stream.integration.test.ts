import { randomUUID } from "node:crypto";
import { getConfig } from "@software/config";
import { SubscriptionStreamEventSchema } from "@software/contract";
import { createSecretToken } from "@software/crypto";
import {
  advanceSubscriptionPeriod,
  cancelSubscription,
  changeSubscriptionStatus,
  createSubscription,
  createSubscriptionInvoice,
  createTaxRate,
  finalizeInvoice,
  findActiveUserSessionById,
  findUserById,
  type Subscription,
  setSubscriptionCancellation,
  updateSubscription,
} from "@software/db";
import {
  MemoryRateLimiter,
  PostgresResourceChangeListener,
  type ResourceChangeTarget,
} from "@software/infra";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../../src/app/index.js";
import type { AuthContext } from "../../../src/middleware/index.js";
import { createInvoiceEncryption } from "../../../src/modules/invoices/encryption.js";
import { createSubscriptionStreamReadService } from "../../../src/modules/subscriptions/reads.js";
import { createIsolatedPostgres } from "../../support/postgres.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;
vi.mock("../../../src/bootstrap/index.js", async (original) => {
  const actual = await original<typeof import("../../../src/bootstrap/index.js")>();
  return {
    ...actual,
    createApiJobQueue: vi.fn((...args: Parameters<typeof actual.createApiJobQueue>) => {
      const queue = actual.createApiJobQueue(...args);
      vi.spyOn(queue, "start").mockResolvedValue();
      vi.spyOn(queue, "stop").mockResolvedValue();
      vi.spyOn(queue, "send").mockRejectedValue(
        new Error("Subscription observation must not enqueue work"),
      );
      return queue;
    }),
  };
});

describe.skipIf(!adminUrl)("subscription SSE with PostgreSQL and real API authentication", () => {
  const postgres = createIsolatedPostgres(
    adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres",
    "subscription_sse",
  );
  const { db } = postgres;
  const merchantId = randomUUID(),
    otherMerchantId = randomUUID();
  const userIds = [randomUUID(), randomUUID(), randomUUID()] as const;
  const actor = { kind: "system", name: "api" } as const;
  const start = new Date("2026-11-01T00:00:00.000Z");
  const end = new Date("2026-12-01T00:00:00.000Z");
  const notifications: ResourceChangeTarget[] = [];
  const listener = new PostgresResourceChangeListener({
    connectionString: postgres.databaseUrl,
    hub: {
      notify(target) {
        if (target.resource === "subscription") notifications.push(target);
      },
      wakeAll() {},
    },
  });
  const catalog = new Map<string, { customerId: string; priceId: string }>();
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  let encryption: ReturnType<typeof createInvoiceEncryption>;
  let origin: string;
  let sessions: Array<{ id: string; token: string }>;
  const path = (id: string, merchant: string = merchantId, mode = "test") =>
    `/v1/merchants/${merchant}/${mode}/subscriptions/${id}/stream`;
  const headers = (index = 0) => ({ authorization: `Bearer ${sessions[index]?.token}` });
  const target = (subscription: Subscription) => ({
    merchant_id: subscription.merchant_id,
    mode: subscription.mode,
    subscription_id: subscription.id,
    actor,
  });

  beforeAll(async () => {
    await postgres.start();
    listener.start();
    await vi.waitFor(() => expect(listener.connected).toBe(true));
    for (const id of [merchantId, otherMerchantId])
      await db
        .insertInto("merchants")
        .values({
          id,
          type: "auto_entrepreneur",
          status: "approved",
          legal_name: "Synthetic merchant",
          display_name: "Synthetic merchant",
          ae_number: `AE-${id}`,
          vat_status: "registered",
          identifiant_fiscal: "IF-SYNTHETIC",
          ice: "123456789012345",
        })
        .execute();
    for (const [index, id] of userIds.entries()) {
      await db
        .insertInto("users")
        .values({
          id,
          email: `${id}@fixture.invalid`,
          full_name: "Synthetic user",
          password_hash: "synthetic",
          email_verified_at: sql<Date>`statement_timestamp()`,
        })
        .execute();
      await db
        .insertInto("merchant_members")
        .values({
          merchant_id: index < 2 ? merchantId : otherMerchantId,
          user_id: id,
          role: index === 1 ? "viewer" : "owner",
        })
        .execute();
    }
    await db
      .insertInto("merchant_members")
      .values({ merchant_id: otherMerchantId, user_id: userIds[0], role: "owner" })
      .execute();
    for (const mode of ["test", "live"] as const) {
      const scope = { merchant_id: merchantId, mode };
      const customer = await db
        .insertInto("customers")
        .values(scope)
        .returning("id")
        .executeTakeFirstOrThrow();
      const product = await db
        .insertInto("products")
        .values({ ...scope, name: "Synthetic service" })
        .returning("id")
        .executeTakeFirstOrThrow();
      const price = await db
        .insertInto("product_prices")
        .values({
          ...scope,
          product_id: product.id,
          unit_amount_minor: 1000n,
          currency: "MAD",
          pricing_type: "recurring",
          billing_interval: "month",
          interval_count: 1,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      catalog.set(mode, { customerId: customer.id, priceId: price.id });
    }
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
      authRateLimiter: new MemoryRateLimiter({
        rule: { capacity: 10_000, refillPerSecond: 10_000 },
      }),
      checkoutConfig: {
        CHECKOUT_PUBLIC_BASE_URL: "https://checkout.example.invalid/c/",
        API_PUBLIC_ORIGIN: "https://api.example.invalid",
      },
      paymentLinksConfig: { PAYMENT_LINK_PUBLIC_BASE_URL: "https://checkout.example.invalid/l/" },
      configureIntegrations(runtime) {
        encryption = createInvoiceEncryption({ encryptor: runtime.crypto.fieldEncryptor });
        return {};
      },
    });
    origin = await app.listen({ host: "127.0.0.1", port: 0 });
  }, 30_000);

  beforeEach(async () => {
    sessions = [];
    for (const userId of userIds) {
      const secret = createSecretToken("session"),
        id = randomUUID();
      await db
        .insertInto("auth_sessions")
        .values({
          id,
          user_id: userId,
          token_hash: Buffer.from(secret.hash, "hex"),
          idle_expires_at: sql<Date>`statement_timestamp() + interval '1 hour'`,
          expires_at: sql<Date>`statement_timestamp() + interval '2 hours'`,
        })
        .execute();
      sessions.push({ id, token: secret.token });
    }
    notifications.length = 0;
  });
  afterAll(async () => {
    const errors: unknown[] = [];
    // This fixture owns the real HTTP clients too. Dispose lingering fetch
    // sockets before awaiting server shutdown (notably with Node 22 keep-alive).
    app?.server.closeAllConnections();
    for (const close of [() => app?.close(), () => listener.close(), () => postgres.close()]) {
      try {
        await close();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length)
      throw new AggregateError(errors, "Could not clean up subscription SSE fixtures");
  }, 30_000);

  async function fresh(mode: "test" | "live" = "test") {
    const data = catalog.get(mode);
    if (!data) throw new Error("Missing fixture catalog");
    return db.transaction().execute((trx) =>
      createSubscription(trx, {
        merchant_id: merchantId,
        mode,
        actor,
        customer_id: data.customerId,
        price_id: data.priceId,
        currency: "MAD",
        tax_calculation: "manual",
        billing_anchor_at: start,
        current_period_start: start,
        current_period_end: end,
        next_invoice_at: start,
      }),
    );
  }
  async function issue(subscription: Subscription, fullyDiscounted = true) {
    const id = randomUUID();
    const scope = { merchant_id: subscription.merchant_id, mode: subscription.mode };
    const ciphertext = await encryption.encryptDetails(
      { ...scope, invoice_id: id },
      {
        issuer: { name: "Private fixture issuer" },
        recipient: { name: "Private fixture recipient" },
      },
    );
    return db.transaction().execute(async (trx) => {
      await createSubscriptionInvoice(trx, {
        ...scope,
        id,
        actor,
        subscription_id: subscription.id,
        expected_period_start: subscription.current_period_start,
        description: "Synthetic service",
        discount_minor: fullyDiscounted ? 1000n : 0n,
        number: `INV-${id}`,
        billing_details_encrypted: ciphertext,
      });
      return finalizeInvoice(trx, { ...scope, invoice_id: id, actor });
    });
  }
  async function open(
    subscription: Subscription,
    requestHeaders: Record<string, string> = headers(),
  ) {
    const controller = new AbortController();
    const response = await fetch(
      `${origin}${path(subscription.id, subscription.merchant_id, subscription.mode)}`,
      {
        headers: requestHeaders,
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
      },
    );
    expect(response.status).toBe(200);
    const body = response.body;
    if (!body) throw new Error("Missing SSE body");
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    async function readEvent() {
      for (;;) {
        const end = buffer.indexOf("\n\n");
        if (end >= 0) {
          const block = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          const data = block.split("\n").find((line) => line.startsWith("data: "));
          if (data) return SubscriptionStreamEventSchema.parse(JSON.parse(data.slice(6)));
          continue;
        }
        const chunk = await reader.read();
        if (chunk.done) return null;
        buffer += decoder.decode(chunk.value, { stream: true });
      }
    }
    return {
      next() {
        const event = readEvent();
        // Cleanup may abort a pending read after a mutation assertion fails.
        void event.catch(() => {});
        return event;
      },
      async close() {
        controller.abort();
        await reader.cancel().catch(() => {});
      },
    };
  }

  it("streams activation from a settled zero-total invoice and subsequent billing transitions", async () => {
    const subscription = await fresh(),
      stream = await open(subscription);
    try {
      expect(await stream.next()).toMatchObject({
        type: "subscription.snapshot",
        data: { subscription: { status: "pending" } },
      });
      const next = stream.next(),
        began = Date.now();
      expect((await issue(subscription)).status).toBe("paid");
      expect(await next).toMatchObject({
        type: "subscription.snapshot",
        data: { subscription: { status: "active", nextInvoiceAt: end.toISOString() } },
      });
      expect(Date.now() - began).toBeLessThan(1500);
      for (const status of ["past_due", "paused", "active"] as const) {
        const next = stream.next();
        await db.transaction().execute((trx) =>
          changeSubscriptionStatus(trx, {
            ...target(subscription),
            status,
            ...(status === "active" ? { next_invoice_at: end } : {}),
          }),
        );
        const event = await next;
        expect(event).toMatchObject({
          type: "subscription.snapshot",
          data: {
            subscription: { status, nextInvoiceAt: status === "paused" ? null : end.toISOString() },
          },
        });
        expect(JSON.stringify(event)).not.toMatch(/billingDetails|Private fixture|providerPayload/);
      }
      const advanced = stream.next();
      await db.transaction().execute((trx) =>
        advanceSubscriptionPeriod(trx, {
          ...target(subscription),
          expected_period_start: start,
          current_period_end: new Date("2027-01-01T00:00:00Z"),
          next_invoice_at: end,
          quantity: 2,
        }),
      );
      expect(await advanced).toMatchObject({
        type: "subscription.snapshot",
        data: {
          subscription: {
            currentPeriodStart: end.toISOString(),
            currentPeriodEnd: "2027-01-01T00:00:00.000Z",
            quantity: 2,
          },
        },
      });
    } finally {
      await stream.close();
    }
  });

  it("keeps a subscription pending when a positive invoice is merely issued", async () => {
    const subscription = await fresh();
    expect((await issue(subscription, false)).status).toBe("open");
    const stream = await open(subscription);
    try {
      expect(await stream.next()).toMatchObject({
        type: "subscription.snapshot",
        data: { subscription: { status: "pending" } },
      });
    } finally {
      await stream.close();
    }
  });

  it("streams scheduled cancellation, cancellation clearing and post-cancel metadata changes", async () => {
    const subscription = await fresh(),
      stream = await open(subscription);
    try {
      await stream.next();
      for (const cancel_at_period_end of [true, false]) {
        const next = stream.next();
        await db
          .transaction()
          .execute((trx) =>
            setSubscriptionCancellation(trx, { ...target(subscription), cancel_at_period_end }),
          );
        expect(await next).toMatchObject({
          type: "subscription.snapshot",
          data: { subscription: { status: "pending", cancelAtPeriodEnd: cancel_at_period_end } },
        });
      }
      const canceled = stream.next();
      await db.transaction().execute((trx) => cancelSubscription(trx, target(subscription)));
      expect(await canceled).toMatchObject({
        type: "subscription.snapshot",
        data: {
          subscription: {
            status: "canceled",
            cancelAtPeriodEnd: false,
            nextInvoiceAt: null,
            canceledAt: expect.any(String),
          },
        },
      });
      const metadata = stream.next();
      await db
        .transaction()
        .execute((trx) =>
          updateSubscription(trx, { ...target(subscription), metadata: { reconciled: true } }),
        );
      expect(await metadata).toMatchObject({
        type: "subscription.snapshot",
        data: { subscription: { status: "canceled", metadata: { reconciled: true } } },
      });
    } finally {
      await stream.close();
    }
  });

  it("streams future-invoice tax settings from a committed configuration change", async () => {
    const subscription = await fresh(),
      stream = await open(subscription);
    const rate = await db.transaction().execute((trx) =>
      createTaxRate(trx, {
        merchant_id: merchantId,
        mode: "test",
        actor,
        display_name: "TVA",
        percentage: "20",
        inclusive: false,
      }),
    );
    try {
      await stream.next();
      const next = stream.next();
      await db.transaction().execute((trx) =>
        updateSubscription(trx, {
          ...target(subscription),
          tax_calculation: "rates",
          default_tax_rate_id: rate.id,
        }),
      );
      expect(await next).toMatchObject({
        type: "subscription.snapshot",
        data: { subscription: { taxCalculation: "rates", defaultTaxRateId: rate.id } },
      });
    } finally {
      await stream.close();
    }
  });

  it("delivers no rolled-back wakeup and publishes only after commit", async () => {
    const subscription = await fresh(),
      stream = await open(subscription);
    try {
      await stream.next();
      notifications.length = 0;
      const rollback = new Error("Synthetic rollback");
      await expect(
        db.transaction().execute(async (trx) => {
          await setSubscriptionCancellation(trx, {
            ...target(subscription),
            cancel_at_period_end: true,
          });
          throw rollback;
        }),
      ).rejects.toBe(rollback);
      await new Promise((resolve) => setTimeout(resolve, 80));
      expect(notifications.filter((n) => n.resourceId === subscription.id)).toEqual([]);
      const next = stream.next();
      void next.catch(() => {});
      await db.transaction().execute(async (trx) => {
        await setSubscriptionCancellation(trx, {
          ...target(subscription),
          cancel_at_period_end: true,
        });
        await new Promise((resolve) => setTimeout(resolve, 80));
        expect(notifications.filter((n) => n.resourceId === subscription.id)).toEqual([]);
      });
      expect(await next).toMatchObject({
        type: "subscription.snapshot",
        data: { subscription: { cancelAtPeriodEnd: true } },
      });
      await vi.waitFor(() =>
        expect(notifications.filter((n) => n.resourceId === subscription.id)).toEqual([
          { resource: "subscription", merchantId, mode: "test", resourceId: subscription.id },
        ]),
      );
    } finally {
      await stream.close();
    }
  });

  it("keeps timestamp-only and unchanged writes quiet", async () => {
    const subscription = await fresh();
    await db
      .updateTable("subscriptions")
      .set({ updated_at: sql<Date>`clock_timestamp()` })
      .where("id", "=", subscription.id)
      .execute();
    await db
      .updateTable("subscriptions")
      .set({ status: "pending" })
      .where("id", "=", subscription.id)
      .execute();
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(notifications.filter((n) => n.resourceId === subscription.id)).toEqual([]);
  });

  it("isolates merchants and modes, rejects anonymous access and permits viewer cookies", async () => {
    const subscription = await fresh();
    if (!app) throw new Error("Missing fixture app");
    for (const request of [
      { url: path(subscription.id, otherMerchantId), headers: headers() },
      { url: path(subscription.id, merchantId, "live"), headers: headers() },
      { url: path(subscription.id), headers: headers(2) },
    ]) {
      const response = await app.inject(request);
      expect(response.statusCode).toBe(404);
      expect(response.body).not.toContain("event:");
    }
    expect((await app.inject({ url: path(subscription.id) })).statusCode).toBe(401);
    const stream = await open(subscription, {
      cookie: `software_session=${sessions[1]?.token}`,
      "x-session-id": sessions[1]?.id ?? "",
    });
    try {
      expect(await stream.next()).toMatchObject({
        type: "subscription.snapshot",
        data: { subscription: { id: subscription.id } },
      });
    } finally {
      await stream.close();
    }
  });

  it.each(["session", "membership", "disabled_user", "unverified_email"])(
    "stops an open stream after %s revocation",
    async (kind) => {
      const subscription = await fresh(),
        stream = await open(subscription);
      try {
        await stream.next();
        if (kind === "session")
          await db
            .updateTable("auth_sessions")
            .set({ revoked_at: sql<Date>`statement_timestamp()` })
            .where("id", "=", sessions[0]?.id ?? "")
            .execute();
        else if (kind === "membership")
          await db
            .deleteFrom("merchant_members")
            .where("merchant_id", "=", merchantId)
            .where("user_id", "=", userIds[0])
            .execute();
        else
          await db
            .updateTable("users")
            .set(
              kind === "disabled_user"
                ? { disabled_at: sql<Date>`statement_timestamp()` }
                : { email_verified_at: null },
            )
            .where("id", "=", userIds[0])
            .execute();
        const next = stream.next();
        await db
          .transaction()
          .execute((trx) =>
            updateSubscription(trx, { ...target(subscription), metadata: { changed: true } }),
          );
        expect(await next).toEqual({
          type: "subscription.stream.error",
          data: { code: "access_denied" },
        });
        expect(await stream.next()).toBeNull();
      } finally {
        await stream.close();
        await db
          .updateTable("users")
          .set({ disabled_at: null, email_verified_at: sql<Date>`statement_timestamp()` })
          .where("id", "=", userIds[0])
          .execute();
        if (kind === "membership")
          await db
            .insertInto("merchant_members")
            .values({ merchant_id: merchantId, user_id: userIds[0], role: "owner" })
            .onConflict((oc) => oc.doNothing())
            .execute();
      }
    },
  );

  it("routes stored live-mode changes and supports observing canceled state on reconnect", async () => {
    const subscription = await fresh("live");
    await db.transaction().execute((trx) => cancelSubscription(trx, target(subscription)));
    const stream = await open(subscription);
    try {
      expect(await stream.next()).toMatchObject({
        type: "subscription.snapshot",
        data: { subscription: { status: "canceled", mode: "live" } },
      });
      const next = stream.next();
      await db
        .transaction()
        .execute((trx) =>
          updateSubscription(trx, { ...target(subscription), metadata: { revision: "1" } }),
        );
      expect(await next).toMatchObject({
        type: "subscription.snapshot",
        data: { subscription: { status: "canceled", metadata: { revision: "1" } } },
      });
      await vi.waitFor(() =>
        expect(
          notifications.some(
            (n) =>
              n.resourceId === subscription.id &&
              n.resource === "subscription" &&
              n.mode === "live",
          ),
        ).toBe(true),
      );
    } finally {
      await stream.close();
    }
  });

  it("rejects API keys and revoked sessions at the stream reader boundary", async () => {
    const subscription = await fresh();
    const user = await findUserById(db, userIds[0]);
    const session = await findActiveUserSessionById(db, userIds[0], sessions[0]?.id ?? "");
    if (!user || !session) throw new Error("Missing fixture session");
    const context: AuthContext = {
      principal: { kind: "session", user, session },
      merchant: { merchantId, mode: "test", role: "owner" },
    };
    const reads = createSubscriptionStreamReadService({ db });
    await db
      .updateTable("auth_sessions")
      .set({ revoked_at: sql<Date>`statement_timestamp()` })
      .where("id", "=", session.id)
      .execute();
    await expect(
      reads.getSnapshot(context, subscription.id, new AbortController().signal),
    ).rejects.toHaveProperty("code", "unauthorized");
    const keyContext = {
      ...context,
      principal: {
        kind: "api_key",
        apiKey: { id: randomUUID(), merchant_id: merchantId, mode: "test" },
        keyHash: "a".repeat(64),
      },
    } as AuthContext;
    await expect(
      reads.getSnapshot(keyContext, subscription.id, new AbortController().signal),
    ).rejects.toHaveProperty("code", "unauthorized");
  });
});
