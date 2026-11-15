import { randomUUID } from "node:crypto";
import { get, type IncomingMessage } from "node:http";
import { getConfig } from "@software/config";
import { PublicCheckoutStreamEventSchema } from "@software/contract";
import { createSecretToken } from "@software/crypto";
import {
  attachCheckoutPayment,
  cancelCheckoutSession,
  claimPaymentForProcessing,
  completeCheckoutSession,
  confirmPaymentSucceeded,
  createCheckoutOrigin,
  createCheckoutSession,
  createPayment,
  expireCheckoutSession,
  provisionPaymentProviderReceivableAccount,
  provisionWallet,
} from "@software/db";
import { MemoryRateLimiter } from "@software/infra";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../../src/app/index.js";
import {
  createConfiguredResourceChanges,
  type ManagedResourceChanges,
} from "../../../src/bootstrap/index.js";
import { createIsolatedPostgres } from "../../support/postgres.js";

// Opt-in: needs CREATEDB. Migrations and cleanup affect only this fixture's unique child database.
const ADMIN_DATABASE_URL = process.env.CHECKOUT_TEST_ADMIN_DATABASE_URL;

vi.mock("../../../src/bootstrap/index.js", async (original) => {
  const actual = await original<typeof import("../../../src/bootstrap/index.js")>();
  return {
    ...actual,
    createApiJobQueue: vi.fn((...args: Parameters<typeof actual.createApiJobQueue>) => {
      const queue = actual.createApiJobQueue(...args);
      vi.spyOn(queue, "start").mockResolvedValue();
      vi.spyOn(queue, "stop").mockResolvedValue();
      vi.spyOn(queue, "send").mockRejectedValue(new Error("Read-only SSE must not enqueue work"));
      return queue;
    }),
    createConfiguredResourceChanges: vi.fn(
      async (...args: Parameters<typeof actual.createConfiguredResourceChanges>) => {
        const changes = await actual.createConfiguredResourceChanges(...args);
        const subscribe = changes.source.subscribe.bind(changes.source);
        vi.spyOn(changes.source, "subscribe").mockImplementation((target) => {
          const subscription = subscribe(target);
          vi.spyOn(subscription, "close");
          return subscription;
        });
        return changes;
      },
    ),
  };
});

describe.skipIf(!ADMIN_DATABASE_URL)(
  "public checkout SSE with PostgreSQL and token authentication",
  () => {
    const postgres = createIsolatedPostgres(
      ADMIN_DATABASE_URL ?? "postgresql://synthetic:synthetic@127.0.0.1:1/postgres",
      "checkout_sse",
    );
    const { db } = postgres;
    const scope = { merchant_id: randomUUID(), mode: "live" as const };
    const actor = { kind: "system", name: "api" } as const;
    const privateEmail = "private-checkout@example.invalid";
    let app: Awaited<ReturnType<typeof buildApp>> | undefined;
    let resourceChanges: ManagedResourceChanges | undefined;
    let origin: string;
    let walletId: string;
    let providerId: number;
    let token: string;
    let checkoutId: string;
    const path = (value = token) => `/v1/public/checkout/${value}/stream`;
    const target = () => ({ ...scope, checkout_session_id: checkoutId });

    beforeAll(async () => {
      await postgres.start();
      await db
        .insertInto("merchants")
        .values({
          id: scope.merchant_id,
          type: "auto_entrepreneur",
          status: "approved",
          legal_name: "Checkout SSE fixture",
          display_name: "Synthetic Shop",
          ae_number: `AE-${scope.merchant_id}`,
        })
        .execute();
      const provider = await db
        .insertInto("payment_providers")
        .values({
          code: `sse_${randomUUID().replaceAll("-", "")}`,
          name: "Synthetic checkout SSE provider",
          active: true,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      providerId = provider.id;
      await db.transaction().execute(async (trx) => {
        await trx
          .insertInto("provider_accounts")
          .values({
            ...scope,
            payment_provider_id: providerId,
            external_merchant_id: randomUUID(),
            active: true,
          })
          .execute();
        await trx
          .insertInto("merchant_verifications")
          .values({
            ...scope,
            payment_provider_id: providerId,
            method: "provider_kyc",
            provider_reference: randomUUID(),
            status: "verified",
            level: "level_1",
          })
          .execute();
        const provisioned = await provisionWallet(trx, {
          ...scope,
          payment_provider_id: providerId,
          currency: "MAD",
        });
        if (!provisioned) throw new Error("Missing checkout fixture wallet");
        walletId = provisioned.wallet.id;
        await provisionPaymentProviderReceivableAccount(trx, {
          payment_provider_id: providerId,
          mode: scope.mode,
          currency: "MAD",
          actor,
        });
        await createCheckoutOrigin(trx, {
          ...scope,
          origin: "https://shop.example.invalid",
          actor,
        });
      });
      app = await buildApp({
        db,
        logger: false,
        config: getConfig({
          DATABASE_URL: postgres.databaseUrl,
          AI_SERVICE_URL: "http://127.0.0.1:1",
          AI_SERVICE_SECRET: "synthetic-assistant-internal-secret-value",
          ASSISTANT_TOOL_SIGNING_KEY: "c".repeat(64),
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
      });
      resourceChanges = await vi.mocked(createConfiguredResourceChanges).mock.results.at(-1)?.value;
      expect(resourceChanges).toBeDefined();
      origin = await app.listen({ host: "127.0.0.1", port: 0 });
    }, 30_000);

    beforeEach(async () => {
      await db
        .updateTable("merchants")
        .set({ status: "approved" })
        .where("id", "=", scope.merchant_id)
        .execute();
      const secret = createSecretToken("checkout");
      token = secret.token;
      const session = await db.transaction().execute((trx) =>
        createCheckoutSession(trx, {
          ...scope,
          public_token_hash: secret.hash,
          wallet_id: walletId,
          amount_minor: 500n,
          currency: "MAD",
          expires_in_seconds: 300,
          customer: { email: privateEmail, phone: "+212600000000", name: "Private fixture" },
          success_url: "https://shop.example.invalid/success",
          cancel_url: "https://shop.example.invalid/cancel",
          line_items: [{ name: "Fixture item", quantity: 1, unit_amount_minor: 500n }],
          actor,
        }),
      );
      checkoutId = session.id;
    });

    afterAll(async () => {
      const errors: unknown[] = [];
      for (const close of [() => app?.close(), () => postgres.close()]) {
        try {
          await close();
        } catch (error) {
          errors.push(error);
        }
      }
      if (errors.length)
        throw new AggregateError(errors, "Could not clean up checkout SSE fixtures");
    }, 30_000);

    async function openEvents() {
      // Own the socket: a global fetch pool can open replacement sockets while this fixture closes.
      const request = get(`${origin}${path()}`, { agent: false });
      const response = await new Promise<IncomingMessage>((resolve, reject) => {
        request.once("response", resolve);
        request.once("error", reject);
        request.setTimeout(25_000, () =>
          request.destroy(new Error("Checkout SSE fixture timed out")),
        );
      });
      const closed = new Promise<void>((resolve) => response.once("close", resolve));
      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toContain("text/event-stream");
      expect(response.headers["cache-control"]).toBe("no-store, no-transform");
      expect(response.headers["referrer-policy"]).toBe("no-referrer");
      const reader = response[Symbol.asyncIterator]();
      const decoder = new TextDecoder();
      let buffer = "";
      return {
        async next() {
          while (true) {
            const end = buffer.indexOf("\n\n");
            if (end >= 0) {
              const block = buffer.slice(0, end);
              buffer = buffer.slice(end + 2);
              const data = block.split("\n").find((line) => line.startsWith("data: "));
              if (data) {
                expect(data).not.toContain(token);
                expect(data).not.toContain(checkoutId);
                expect(data).not.toContain(scope.merchant_id);
                expect(data).not.toContain(privateEmail);
                expect(data).not.toContain("https://shop.example.invalid/");
                return PublicCheckoutStreamEventSchema.parse(JSON.parse(data.slice(6)));
              }
              continue;
            }
            const chunk = await reader.next();
            if (chunk.done) return null;
            buffer += decoder.decode(chunk.value, { stream: true });
          }
        },
        async close() {
          request.destroy();
          response.destroy();
          await closed;
        },
      };
    }

    it("streams committed open, redirected and complete states through the real capture workflow", async () => {
      const stream = await openEvents();
      try {
        expect(await stream.next()).toMatchObject({
          type: "checkout.snapshot",
          data: {
            checkoutSession: {
              status: "open",
              amountMinor: "500",
              merchantDisplayName: "Synthetic Shop",
            },
          },
        });
        expect(resourceChanges?.source.subscribe).toHaveBeenCalledWith({
          resource: "checkout_session",
          merchantId: scope.merchant_id,
          mode: scope.mode,
          resourceId: checkoutId,
        });
        const payment = await db.transaction().execute(async (trx) => {
          const { payment } = await createPayment(trx, {
            ...scope,
            wallet_id: walletId,
            amount_minor: 500n,
            currency: "MAD",
            idempotency_key: randomUUID(),
            actor,
          });
          await claimPaymentForProcessing(trx, { ...scope, payment_id: payment.id, actor });
          await attachCheckoutPayment(trx, { ...target(), payment_id: payment.id });
          return payment;
        });
        expect(await stream.next()).toMatchObject({
          type: "checkout.snapshot",
          data: { checkoutSession: { status: "redirected" } },
        });
        await expect(
          db.transaction().execute((trx) => expireCheckoutSession(trx, { ...target(), actor })),
        ).rejects.toMatchObject({ code: "payment_in_progress" });
        await db.transaction().execute(async (trx) => {
          await confirmPaymentSucceeded(trx, {
            ...scope,
            payment_id: payment.id,
            payment_provider_id: providerId,
            order_ref: payment.order_ref,
            amount_minor: payment.amount_minor,
            currency: payment.currency,
            provider_transaction_reference: `synthetic-${payment.id}`,
            source: "payment_provider_callback",
            succeeded_at: new Date(),
            actor,
          });
          await completeCheckoutSession(trx, target());
        });
        expect(await stream.next()).toMatchObject({
          type: "checkout.snapshot",
          data: { checkoutSession: { status: "complete", completedAt: expect.any(String) } },
        });
        expect(await stream.next()).toBeNull();
        const stored = await db
          .selectFrom("payments")
          .select("capture_transaction_id")
          .where("id", "=", payment.id)
          .executeTakeFirstOrThrow();
        expect(stored.capture_transaction_id).toBeTruthy();
        const replay = await openEvents();
        try {
          expect(await replay.next()).toMatchObject({
            type: "checkout.snapshot",
            data: { checkoutSession: { status: "complete" } },
          });
          expect(await replay.next()).toBeNull();
        } finally {
          await replay.close();
        }
      } finally {
        await stream.close();
      }
    }, 15_000);

    it("rechecks merchant eligibility on fallback and rejects reconnects after suspension", async () => {
      const stream = await openEvents();
      try {
        await stream.next();
        await db
          .updateTable("merchants")
          .set({ status: "suspended" })
          .where("id", "=", scope.merchant_id)
          .execute();
        expect(await stream.next()).toEqual({
          type: "checkout.stream.error",
          data: { code: "access_denied" },
        });
        expect(await stream.next()).toBeNull();
        const replay = await app?.inject({ url: path() });
        expect(replay?.statusCode).toBe(401);
        expect(replay?.headers["referrer-policy"]).toBe("no-referrer");
      } finally {
        await stream.close();
      }
    }, 25_000);

    it("keeps rolled-back state private and wakes for the next committed projection change", async () => {
      const stream = await openEvents();
      try {
        await stream.next();
        const next = stream.next();
        const trx = await db.startTransaction().execute();
        try {
          await cancelCheckoutSession(trx, { ...target(), actor });
        } finally {
          await trx.rollback().execute();
        }
        await db
          .updateTable("checkout_sessions")
          .set({ locale: "ar" })
          .where("id", "=", checkoutId)
          .execute();
        expect(await next).toMatchObject({
          type: "checkout.snapshot",
          data: { checkoutSession: { status: "open", locale: "ar" } },
        });
      } finally {
        await stream.close();
      }
    });

    it("reconciles an existing stream when its PostgreSQL listener reconnects", async () => {
      const stream = await openEvents();
      try {
        await stream.next();
        await vi.waitFor(async () => {
          const connections = await sql<{ pid: number }>`
            SELECT pid FROM pg_catalog.pg_stat_activity
            WHERE datname = current_database()
              AND application_name = 'software-resource-notifications'
              AND state = 'idle' AND query = 'LISTEN resource_changes_v1'
          `.execute(db);
          expect(connections.rows).toHaveLength(1);
        });
        await sql`
          SELECT pg_catalog.pg_terminate_backend(pid)
          FROM pg_catalog.pg_stat_activity
          WHERE datname = current_database()
            AND application_name = 'software-resource-notifications'
        `.execute(db);
        await db.transaction().execute((trx) => cancelCheckoutSession(trx, { ...target(), actor }));
        expect(await stream.next()).toMatchObject({
          type: "checkout.snapshot",
          data: { checkoutSession: { status: "canceled" } },
        });
        expect(await stream.next()).toBeNull();
      } finally {
        await stream.close();
      }
    }, 8_000);

    it("returns safe JSON authentication errors for unknown and malformed tokens", async () => {
      for (const value of [createSecretToken("checkout").token, "invalid"]) {
        const response = await app?.inject({ url: path(value) });
        expect(response?.statusCode).toBe(401);
        expect(response?.headers["content-type"]).toContain("application/json");
        expect(response?.headers["cache-control"]).toBe("no-store");
        expect(response?.headers["referrer-policy"]).toBe("no-referrer");
        expect(response?.json()).toHaveProperty("error.code", "unauthorized");
        expect(response?.body).not.toContain(value);
        expect(response?.body).not.toContain("event:");
      }
    });

    it.each(["expired", "canceled"] as const)(
      "sends a persisted %s state once and closes",
      async (status) => {
        await db.transaction().execute((trx) =>
          (status === "expired" ? expireCheckoutSession : cancelCheckoutSession)(trx, {
            ...target(),
            actor,
          }),
        );
        const stream = await openEvents();
        try {
          expect(await stream.next()).toMatchObject({
            type: "checkout.snapshot",
            data: { checkoutSession: { status } },
          });
          expect(await stream.next()).toBeNull();
        } finally {
          await stream.close();
        }
      },
    );

    it("keeps subscriptions read-only when a public subscriber disconnects", async () => {
      const before = await db
        .selectFrom("payments")
        .select(({ fn }) => fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const stream = await openEvents();
      try {
        expect(await stream.next()).toMatchObject({ type: "checkout.snapshot" });
      } finally {
        await stream.close();
      }
      const subscription = resourceChanges
        ? vi.mocked(resourceChanges.source.subscribe).mock.results.at(-1)?.value
        : undefined;
      expect(subscription).toBeDefined();
      await vi.waitFor(() => expect(subscription?.close).toHaveBeenCalled());
      const stored = await db
        .selectFrom("checkout_sessions")
        .select(["status", "payment_id"])
        .where("id", "=", checkoutId)
        .executeTakeFirstOrThrow();
      expect(stored).toEqual({ status: "open", payment_id: null });
      const after = await db
        .selectFrom("payments")
        .select(({ fn }) => fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      expect(after.count).toBe(before.count);
    });
  },
);
