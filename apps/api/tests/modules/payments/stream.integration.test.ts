import { randomUUID } from "node:crypto";
import { getConfig } from "@software/config";
import { PaymentStreamEventSchema } from "@software/contract";
import { type ApiKeyHasher, createSecretToken } from "@software/crypto";
import {
  claimPaymentForProcessing,
  confirmPaymentFailed,
  confirmPaymentSucceeded,
  createApiKey,
  createDatabase,
  createPayment,
  type Payment,
  provisionPaymentProviderReceivableAccount,
  provisionWallet,
} from "@software/db";
import { MemoryRateLimiter } from "@software/infra";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrationProvider } from "../../../../../packages/db/src/migrations/provider.js";
import { buildApp } from "../../../src/app/index.js";

// Opt-in: this connection needs CREATEDB. Only the uniquely named child database is migrated/dropped.
const ADMIN_DATABASE_URL = process.env.PAYMENTS_TEST_ADMIN_DATABASE_URL;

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
  "payment SSE with real PostgreSQL and API authentication",
  () => {
    const databaseName = `payment_sse_${randomUUID().replaceAll("-", "")}`;
    const adminUrl = new URL(
      ADMIN_DATABASE_URL ?? "postgresql://synthetic:synthetic@127.0.0.1:1/postgres",
    );
    const databaseUrl = new URL(adminUrl);
    databaseUrl.pathname = `/${databaseName}`;
    const admin = createDatabase({ DATABASE_URL: adminUrl.href });
    const db = createDatabase({ DATABASE_URL: databaseUrl.href });
    const merchantIds = [randomUUID(), randomUUID()] as const;
    const userIds = [randomUUID(), randomUUID()] as const;
    const actor = { kind: "system", name: "api" } as const;
    const scopes = [
      { merchant_id: merchantIds[0], mode: "test" as const },
      { merchant_id: merchantIds[0], mode: "live" as const },
      { merchant_id: merchantIds[1], mode: "test" as const },
    ];
    const wallets: string[] = [];
    let created = false;
    let providerId: number;
    let app: Awaited<ReturnType<typeof buildApp>> | undefined;
    let hasher: ApiKeyHasher;
    let origin: string;
    let payment: Payment;
    let sessionId: string;
    let ownerToken: string;
    let outsiderToken: string;
    let apiKey: { id: string; token: string };
    const path = (merchantId = merchantIds[0], mode = "test", paymentId = payment.id) =>
      `/v1/merchants/${merchantId}/${mode}/payments/${paymentId}/stream`;
    const headers = (token = ownerToken) => ({ authorization: `Bearer ${token}` });

    beforeAll(async () => {
      await sql`CREATE DATABASE ${sql.id(databaseName)} WITH TEMPLATE template0`.execute(admin);
      created = true;
      const migration = await new Migrator({ db, provider: migrationProvider }).migrateToLatest();
      if (migration.error) throw migration.error;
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
          DATABASE_URL: databaseUrl.href,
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
          permissions: ["payments:read"],
          ttl_seconds: 3600,
        }),
      );
      if (!stored) throw new Error("Missing fixture API key");
      apiKey = { id: stored.id, token: generated.key };
      payment = await requestPayment();
    });

    afterAll(async () => {
      const errors: unknown[] = [];
      for (const close of [
        () => app?.close(),
        () => db.destroy(),
        () =>
          created
            ? sql`DROP DATABASE ${sql.id(databaseName)} WITH (FORCE)`.execute(admin)
            : undefined,
        () => admin.destroy(),
      ]) {
        try {
          await close();
        } catch (error) {
          errors.push(error);
        }
      }
      if (errors.length)
        throw new AggregateError(errors, "Could not clean up payment SSE fixtures");
    }, 30_000);

    async function requestPayment(index = 0) {
      const scope = scopes[index];
      const walletId = wallets[index];
      if (!scope || !walletId) throw new Error("Missing payment fixture scope");
      return (
        await db.transaction().execute((trx) =>
          createPayment(trx, {
            ...scope,
            wallet_id: walletId,
            amount_minor: 500n,
            currency: "MAD",
            idempotency_key: randomUUID(),
            actor,
          }),
        )
      ).payment;
    }

    async function submit() {
      return (
        await db.transaction().execute((trx) =>
          claimPaymentForProcessing(trx, {
            merchant_id: payment.merchant_id,
            mode: payment.mode,
            payment_id: payment.id,
            actor,
          }),
        )
      ).payment;
    }

    function outcome() {
      return {
        merchant_id: payment.merchant_id,
        mode: payment.mode,
        payment_id: payment.id,
        payment_provider_id: providerId,
        order_ref: payment.order_ref,
        amount_minor: payment.amount_minor,
        currency: payment.currency,
        actor,
        provider_transaction_reference: `synthetic-${payment.id}`,
        source: "payment_provider_callback" as const,
      };
    }

    async function openEvents(token = ownerToken) {
      const controller = new AbortController();
      const response = await fetch(`${origin}${path()}`, {
        headers: headers(token),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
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
              if (data) return PaymentStreamEventSchema.parse(JSON.parse(data.slice(6)));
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

    it("streams committed created, pending and paid snapshots using the real capture workflow", async () => {
      const stream = await openEvents();
      try {
        expect(await stream.next()).toMatchObject({
          type: "payment.snapshot",
          data: { payment: { id: payment.id, status: "created" } },
        });
        await submit();
        expect(await stream.next()).toMatchObject({
          type: "payment.snapshot",
          data: { payment: { status: "pending" } },
        });
        await db
          .transaction()
          .execute((trx) =>
            confirmPaymentSucceeded(trx, { ...outcome(), succeeded_at: new Date() }),
          );
        expect(await stream.next()).toMatchObject({
          type: "payment.snapshot",
          data: { payment: { status: "succeeded", amountMinor: "500" } },
        });
        expect(await stream.next()).toBeNull();
        const stored = await db
          .selectFrom("payments")
          .select(["status", "capture_transaction_id"])
          .where("id", "=", payment.id)
          .executeTakeFirstOrThrow();
        expect(stored.status).toBe("succeeded");
        expect(stored.capture_transaction_id).toBeTruthy();
        const history = await app?.inject({
          url: path().replace(/\/stream$/, "/events"),
          headers: headers(),
        });
        expect(history?.json().items.map((event: { toStatus: string }) => event.toStatus)).toEqual([
          "created",
          "pending",
          "succeeded",
        ]);
      } finally {
        await stream.close();
      }
    }, 15_000);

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
        expect(response?.body).not.toContain("payment.snapshot");
      }
    });

    it("closes an open subscription after its session is revoked", async () => {
      const stream = await openEvents();
      try {
        await stream.next();
        await db
          .updateTable("auth_sessions")
          .set({ revoked_at: sql<Date>`statement_timestamp()` })
          .where("id", "=", sessionId)
          .execute();
        expect(await stream.next()).toEqual({
          type: "payment.stream.error",
          data: { code: "access_denied" },
        });
        expect(await stream.next()).toBeNull();
        const replay = await app?.inject({ url: path(), headers: headers() });
        expect(replay?.statusCode).toBe(401);
        expect(replay?.headers["www-authenticate"]).toBe("Bearer");
      } finally {
        await stream.close();
      }
    });

    it("rechecks a real API key and closes its stream after revocation", async () => {
      const stream = await openEvents(apiKey.token);
      try {
        expect(await stream.next()).toMatchObject({
          type: "payment.snapshot",
          data: { payment: { id: payment.id } },
        });
        await db
          .updateTable("api_keys")
          .set({ revoked_at: sql<Date>`statement_timestamp()` })
          .where("id", "=", apiKey.id)
          .execute();
        expect(await stream.next()).toEqual({
          type: "payment.stream.error",
          data: { code: "access_denied" },
        });
        expect(await stream.next()).toBeNull();
        const replay = await app?.inject({ url: path(), headers: headers(apiKey.token) });
        expect(replay?.statusCode).toBe(401);
      } finally {
        await stream.close();
      }
    });

    it("reconnects to the latest committed failed outcome", async () => {
      const first = await openEvents();
      try {
        await first.next();
      } finally {
        await first.close();
      }
      await submit();
      await db
        .transaction()
        .execute((trx) => confirmPaymentFailed(trx, { ...outcome(), failure_code: "declined" }));
      const resumed = await openEvents();
      try {
        expect(await resumed.next()).toMatchObject({
          type: "payment.snapshot",
          data: { payment: { id: payment.id, status: "failed", failureCode: "declined" } },
        });
        expect(await resumed.next()).toBeNull();
      } finally {
        await resumed.close();
      }
    });

    it("returns JSON authentication errors before opening SSE", async () => {
      const response = await app?.inject({ url: path() });
      expect(response?.statusCode).toBe(401);
      expect(response?.headers["content-type"]).toContain("application/json");
      expect(response?.json()).toHaveProperty("error.code", "unauthorized");
    });
  },
);
