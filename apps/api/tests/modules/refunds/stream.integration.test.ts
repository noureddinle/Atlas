import { randomUUID } from "node:crypto";
import { getConfig } from "@software/config";
import { RefundStreamEventSchema } from "@software/contract";
import { type ApiKeyHasher, createSecretToken } from "@software/crypto";
import {
  cancelRefundRequest,
  claimPaymentForProcessing,
  claimRefundForProcessing,
  confirmPaymentSucceeded,
  confirmRefundFailed,
  confirmRefundSucceeded,
  createApiKey,
  createPayment,
  provisionPaymentProviderReceivableAccount,
  provisionPaymentProviderSafeguardAccount,
  provisionWallet,
  type Refund,
  recordConfirmedSettlement,
  recordRefundSubmission,
  requestRefund,
} from "@software/db";
import {
  MemoryRateLimiter,
  PostgresResourceChangeListener,
  type ResourceChangeTarget,
} from "@software/infra";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../../src/app/index.js";
import { createIsolatedPostgres } from "../../support/postgres.js";

// Opt-in: this connection needs CREATEDB. Only the uniquely named child database is migrated/dropped.
const ADMIN_DATABASE_URL = process.env.REFUNDS_TEST_ADMIN_DATABASE_URL;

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
  };
});

describe.skipIf(!ADMIN_DATABASE_URL)(
  "refund SSE with real PostgreSQL and API authentication",
  () => {
    const postgres = createIsolatedPostgres(
      ADMIN_DATABASE_URL ?? "postgresql://synthetic:synthetic@127.0.0.1:1/postgres",
      "refund_sse",
    );
    const { db } = postgres;
    const merchantIds = [randomUUID(), randomUUID()] as const;
    const userIds = [randomUUID(), randomUUID()] as const;
    const actor = { kind: "system", name: "api" } as const;
    const scopes = [
      { merchant_id: merchantIds[0], mode: "test" as const },
      { merchant_id: merchantIds[0], mode: "live" as const },
      { merchant_id: merchantIds[1], mode: "test" as const },
    ];
    const wallets: string[] = [];
    const notifications: ResourceChangeTarget[] = [];
    const listener = new PostgresResourceChangeListener({
      connectionString: postgres.databaseUrl,
      hub: {
        notify: (target) => {
          if (target.resource === "refund") notifications.push(target);
        },
        wakeAll() {},
      },
    });
    let providerId: number;
    let app: Awaited<ReturnType<typeof buildApp>> | undefined;
    let hasher: ApiKeyHasher;
    let origin: string;
    let refund: Refund;
    let sessionId: string;
    let ownerToken: string;
    let outsiderToken: string;
    let apiKey: { id: string; token: string };
    const path = (merchantId = merchantIds[0], mode = "test", refundId = refund.id) =>
      `/v1/merchants/${merchantId}/${mode}/refunds/${refundId}/stream`;
    const headers = (token = ownerToken) => ({ authorization: `Bearer ${token}` });

    beforeAll(async () => {
      await postgres.start();
      listener.start();
      await vi.waitFor(() => expect(listener.connected).toBe(true));
      for (const id of merchantIds) {
        await db
          .insertInto("merchants")
          .values({
            id,
            type: "auto_entrepreneur",
            status: "approved",
            legal_name: "SSE fixture",
            display_name: "SSE fixture",
            ae_number: `AE-${id}`,
          })
          .execute();
      }
      for (const id of userIds) {
        await db
          .insertInto("users")
          .values({
            id,
            email: `${id}@example.invalid`,
            password_hash: "synthetic-unused",
            full_name: "SSE fixture",
            email_verified_at: sql<Date>`statement_timestamp()`,
          })
          .execute();
      }
      for (const merchantId of merchantIds) {
        await db
          .insertInto("merchant_members")
          .values({ merchant_id: merchantId, user_id: userIds[0], role: "owner" })
          .execute();
      }
      const provider = await db
        .insertInto("payment_providers")
        .values({
          code: `sse_${randomUUID().replaceAll("-", "")}`,
          name: "Synthetic SSE provider",
          active: true,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      providerId = provider.id;
      for (const scope of scopes) {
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
          if (!provisioned) throw new Error("Missing fixture wallet");
          wallets.push(provisioned.wallet.id);
          await provisionPaymentProviderSafeguardAccount(trx, {
            payment_provider_id: providerId,
            mode: scope.mode,
            currency: "MAD",
            actor,
          });
          await provisionPaymentProviderReceivableAccount(trx, {
            payment_provider_id: providerId,
            mode: scope.mode,
            currency: "MAD",
            actor,
          });
        });
      }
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
        configureIntegrations(runtime) {
          hasher = runtime.crypto.apiKeyHasher;
          return {};
        },
      });
      origin = await app.listen({ host: "127.0.0.1", port: 0 });
    }, 30_000);

    beforeEach(async () => {
      for (const [index, userId] of userIds.entries()) {
        const secret = createSecretToken("session");
        const id = randomUUID();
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
        if (index === 0) {
          sessionId = id;
          ownerToken = secret.token;
        } else outsiderToken = secret.token;
      }
      const generated = hasher.generate("sk", "test");
      const stored = await db.transaction().execute((trx) =>
        createApiKey(trx, {
          merchant_id: merchantIds[0],
          mode: "test",
          key_hash: generated.hash,
          prefix: generated.prefix,
          label: "SSE fixture",
          permissions: ["refunds:read"],
          ttl_seconds: 3600,
        }),
      );
      if (!stored) throw new Error("Missing fixture API key");
      apiKey = { id: stored.id, token: generated.key };
      refund = await requestFixtureRefund();
      notifications.length = 0;
    });

    afterAll(async () => {
      const errors: unknown[] = [];
      for (const close of [() => app?.close(), () => listener.close(), () => postgres.close()]) {
        try {
          await close();
        } catch (error) {
          errors.push(error);
        }
      }
      if (errors.length) throw new AggregateError(errors, "Could not clean up refund SSE fixtures");
    }, 30_000);

    async function requestFixtureRefund(index = 0, amountMinor = 500n) {
      const scope = scopes[index];
      const walletId = wallets[index];
      if (!scope || !walletId) throw new Error("Missing refund fixture scope");
      const { payment } = await db.transaction().execute((trx) =>
        createPayment(trx, {
          ...scope,
          wallet_id: walletId,
          amount_minor: 1_000n,
          currency: "MAD",
          idempotency_key: randomUUID(),
          actor,
        }),
      );
      await db.transaction().execute((trx) =>
        claimPaymentForProcessing(trx, {
          ...scope,
          payment_id: payment.id,
          actor,
        }),
      );
      const providerReference = `synthetic-capture-${payment.id}`;
      await db.transaction().execute((trx) =>
        confirmPaymentSucceeded(trx, {
          ...scope,
          payment_id: payment.id,
          payment_provider_id: providerId,
          order_ref: payment.order_ref,
          amount_minor: payment.amount_minor,
          currency: payment.currency,
          actor,
          provider_transaction_reference: providerReference,
          succeeded_at: new Date(),
          source: "payment_provider_callback",
        }),
      );
      await db.transaction().execute((trx) =>
        recordConfirmedSettlement(trx, {
          ...scope,
          payment_provider_id: providerId,
          provider_reference: `synthetic-settlement-${payment.id}`,
          confirmation_source: "provider_report",
          period_start: "2026-11-15",
          period_end: "2026-11-15",
          settled_at: new Date(),
          currency: "MAD",
          gross_minor: 1_000n,
          fees_minor: 0n,
          net_minor: 1_000n,
          actor,
          lines: [
            {
              payment_id: payment.id,
              provider_transaction_reference: providerReference,
              amount_minor: 1_000n,
              fee_minor: 0n,
            },
          ],
        }),
      );
      return (
        await db.transaction().execute((trx) =>
          requestRefund(trx, {
            ...scope,
            payment_id: payment.id,
            amount_minor: amountMinor,
            currency: "MAD",
            reason_code: "requested_by_customer",
            idempotency_key: randomUUID(),
            actor,
          }),
        )
      ).refund;
    }

    async function submit() {
      return (await db.transaction().execute((trx) => claimRefundForProcessing(trx, target())))
        .refund;
    }

    function target() {
      if (refund.merchant_id === null || refund.mode === null)
        throw new Error("Missing fixture refund scope");
      return { merchant_id: refund.merchant_id, mode: refund.mode, refund_id: refund.id, actor };
    }

    function outcome() {
      return {
        ...target(),
        payment_id: refund.payment_id,
        payment_provider_id: providerId,
        provider_transaction_reference: `synthetic-capture-${refund.payment_id}`,
        provider_refund_reference: `private-provider-${refund.id}`,
        amount_minor: refund.amount_minor,
        currency: "MAD",
      };
    }

    async function openEvents(token = ownerToken) {
      const controller = new AbortController();
      const response = await fetch(`${origin}${path()}`, {
        headers: headers(token),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25_000)]),
      });
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain("text/event-stream");
      const reader = response.body?.getReader();
      if (!reader) throw new Error("Missing SSE body");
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
              if (data) return RefundStreamEventSchema.parse(JSON.parse(data.slice(6)));
              continue;
            }
            const chunk = await reader.read();
            if (chunk.done) return null;
            buffer += decoder.decode(chunk.value, { stream: true });
          }
        },
        async close() {
          controller.abort();
          await reader.cancel().catch(() => {});
        },
      };
    }

    it("streams committed requested, processing, pending and succeeded states using real journals", async () => {
      const stream = await openEvents();
      try {
        expect(await stream.next()).toMatchObject({
          type: "refund.snapshot",
          data: { refund: { id: refund.id, status: "requested" } },
        });
        const started = Date.now();
        const next = stream.next();
        await db.transaction().execute(async (trx) => {
          await claimRefundForProcessing(trx, target());
          await new Promise((resolve) => setTimeout(resolve, 80));
          expect(notifications).toEqual([]);
        });
        expect(await next).toMatchObject({
          type: "refund.snapshot",
          data: { refund: { status: "processing" } },
        });
        expect(Date.now() - started).toBeLessThan(1500);
        await vi.waitFor(() => expect(notifications).toHaveLength(1));
        expect(notifications[0]).toEqual({
          resource: "refund",
          merchantId: merchantIds[0],
          mode: "test",
          resourceId: refund.id,
        });
        await db.transaction().execute((trx) => recordRefundSubmission(trx, outcome()));
        expect(await stream.next()).toMatchObject({
          type: "refund.snapshot",
          data: { refund: { status: "pending" } },
        });
        const beforeOutcome = await db
          .selectFrom("payments")
          .select("amount_refunded_minor")
          .where("id", "=", refund.payment_id)
          .executeTakeFirstOrThrow();
        expect(beforeOutcome.amount_refunded_minor).toBe(0n);
        await db
          .transaction()
          .execute((trx) =>
            confirmRefundSucceeded(trx, { ...outcome(), succeeded_at: new Date() }),
          );
        const terminal = await stream.next();
        expect(terminal).toMatchObject({
          type: "refund.snapshot",
          data: { refund: { status: "succeeded", amountMinor: "500", currency: "MAD" } },
        });
        expect(JSON.stringify(terminal)).not.toContain("private-");
        expect(await stream.next()).toBeNull();
        const stored = await db
          .selectFrom("refunds")
          .select(["reservation_transaction_id", "completion_transaction_id"])
          .where("id", "=", refund.id)
          .executeTakeFirstOrThrow();
        expect(stored.reservation_transaction_id).toBeTruthy();
        expect(stored.completion_transaction_id).toBeTruthy();
        const payment = await db
          .selectFrom("payments")
          .select(["status", "amount_refunded_minor"])
          .where("id", "=", refund.payment_id)
          .executeTakeFirstOrThrow();
        expect(payment).toEqual({ status: "partially_refunded", amount_refunded_minor: 500n });
      } finally {
        await stream.close();
      }
    });

    it("delivers no wakeup for a rolled-back claim and observes a real cancellation", async () => {
      const stream = await openEvents();
      try {
        await stream.next();
        const rollback = new Error("Synthetic rollback");
        await expect(
          db.transaction().execute(async (trx) => {
            await claimRefundForProcessing(trx, target());
            throw rollback;
          }),
        ).rejects.toBe(rollback);
        await new Promise((resolve) => setTimeout(resolve, 80));
        expect(notifications).toEqual([]);
        const stored = await db
          .selectFrom("refunds")
          .select("status")
          .where("id", "=", refund.id)
          .executeTakeFirstOrThrow();
        expect(stored.status).toBe("requested");
        await db.transaction().execute((trx) => cancelRefundRequest(trx, target()));
        expect(await stream.next()).toMatchObject({
          type: "refund.snapshot",
          data: { refund: { status: "canceled" } },
        });
        expect(await stream.next()).toBeNull();
        const payment = await db
          .selectFrom("payments")
          .select("amount_refunded_minor")
          .where("id", "=", refund.payment_id)
          .executeTakeFirstOrThrow();
        expect(payment.amount_refunded_minor).toBe(0n);
      } finally {
        await stream.close();
      }
    });

    it("keeps private and timestamp-only updates quiet, then reconnects to a definitive failed outcome", async () => {
      const stream = await openEvents();
      try {
        await stream.next();
        await submit();
        expect(await stream.next()).toMatchObject({
          type: "refund.snapshot",
          data: { refund: { status: "processing" } },
        });
        await vi.waitFor(() => expect(notifications).toHaveLength(1));
        notifications.length = 0;
        // Assign the private provider acknowledgement without changing the public status.
        await db
          .updateTable("refunds")
          .set({ provider_refund_reference: outcome().provider_refund_reference })
          .where("id", "=", refund.id)
          .execute();
        await db
          .updateTable("refunds")
          .set({ updated_at: sql<Date>`clock_timestamp()` })
          .where("id", "=", refund.id)
          .execute();
        await new Promise((resolve) => setTimeout(resolve, 80));
        expect(notifications).toEqual([]);
      } finally {
        await stream.close();
      }
      await db
        .transaction()
        .execute((trx) =>
          confirmRefundFailed(trx, { ...outcome(), failure_code: "provider_rejected" }),
        );
      const resumed = await openEvents();
      try {
        const event = await resumed.next();
        expect(event).toMatchObject({
          type: "refund.snapshot",
          data: { refund: { id: refund.id, status: "failed" } },
        });
        expect(JSON.stringify(event)).not.toContain("private-");
        expect(await resumed.next()).toBeNull();
        const payment = await db
          .selectFrom("payments")
          .select("amount_refunded_minor")
          .where("id", "=", refund.payment_id)
          .executeTakeFirstOrThrow();
        expect(payment.amount_refunded_minor).toBe(0n);
      } finally {
        await resumed.close();
      }
    });

    it("projects a complete refund and its committed payment counter", async () => {
      refund = await requestFixtureRefund(0, 1_000n);
      await submit();
      await db
        .transaction()
        .execute((trx) => confirmRefundSucceeded(trx, { ...outcome(), succeeded_at: new Date() }));
      const stream = await openEvents();
      try {
        expect(await stream.next()).toMatchObject({
          type: "refund.snapshot",
          data: { refund: { status: "succeeded", amountMinor: "1000" } },
        });
        expect(await stream.next()).toBeNull();
        const payment = await db
          .selectFrom("payments")
          .select(["status", "amount_refunded_minor"])
          .where("id", "=", refund.payment_id)
          .executeTakeFirstOrThrow();
        expect(payment).toEqual({ status: "refunded", amount_refunded_minor: 1_000n });
      } finally {
        await stream.close();
      }
    });

    it("isolates merchant, mode and membership through the real middleware", async () => {
      for (const [url, token, status] of [
        [path(merchantIds[1]), ownerToken, 404],
        [path(merchantIds[0], "live"), ownerToken, 404],
        [path(), outsiderToken, 404],
        [path(merchantIds[0], "live"), apiKey.token, 401],
      ] as const) {
        const response = await app?.inject({ url, headers: headers(token) });
        expect(response?.statusCode).toBe(status);
        expect(response?.headers["content-type"]).toContain("application/json");
        expect(response?.body).not.toContain("refund.snapshot");
      }
    });

    it.each(["session", "api_key"] as const)(
      "rechecks revoked %s access before exposing a committed change",
      async (kind) => {
        const stream = await openEvents(kind === "session" ? ownerToken : apiKey.token);
        try {
          await stream.next();
          if (kind === "session")
            await db
              .updateTable("auth_sessions")
              .set({ revoked_at: sql<Date>`statement_timestamp()` })
              .where("id", "=", sessionId)
              .execute();
          else
            await db
              .updateTable("api_keys")
              .set({ revoked_at: sql<Date>`statement_timestamp()` })
              .where("id", "=", apiKey.id)
              .execute();
          await submit();
          expect(await stream.next()).toEqual({
            type: "refund.stream.error",
            data: { code: "access_denied" },
          });
          expect(await stream.next()).toBeNull();
          const response = await app?.inject({
            url: path(),
            headers: headers(kind === "session" ? ownerToken : apiKey.token),
          });
          expect(response?.statusCode).toBe(401);
        } finally {
          await stream.close();
        }
      },
    );

    it("detects membership revocation on fallback without a refund update", async () => {
      const stream = await openEvents();
      try {
        await stream.next();
        await db
          .deleteFrom("merchant_members")
          .where("merchant_id", "=", merchantIds[0])
          .where("user_id", "=", userIds[0])
          .execute();
        expect(await stream.next()).toEqual({
          type: "refund.stream.error",
          data: { code: "access_denied" },
        });
        expect(await stream.next()).toBeNull();
      } finally {
        await stream.close();
        await db
          .insertInto("merchant_members")
          .values({ merchant_id: merchantIds[0], user_id: userIds[0], role: "owner" })
          .execute();
      }
    }, 25_000);

    it("returns JSON authentication errors before opening SSE", async () => {
      const response = await app?.inject({ url: path() });
      expect(response?.statusCode).toBe(401);
      expect(response?.headers["content-type"]).toContain("application/json");
      expect(response?.json()).toHaveProperty("error.code", "unauthorized");
    });
  },
);
