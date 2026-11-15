import { randomUUID } from "node:crypto";
import { getConfig } from "@software/config";
import { PayoutStreamEventSchema } from "@software/contract";
import { type ApiKeyHasher, createSecretToken } from "@software/crypto";
import {
  cancelPayoutRequest,
  claimPayoutForProcessing,
  confirmPayoutFailed,
  confirmPayoutPaid,
  createApiKey,
  type Payout,
  postLedgerTransaction,
  provisionPaymentProviderSafeguardAccount,
  provisionWallet,
  recordPayoutSubmission,
  requestPayout,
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
const ADMIN_DATABASE_URL = process.env.PAYOUTS_TEST_ADMIN_DATABASE_URL;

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
  "payout SSE with real PostgreSQL and API authentication",
  () => {
    const postgres = createIsolatedPostgres(
      ADMIN_DATABASE_URL ?? "postgresql://synthetic:synthetic@127.0.0.1:1/postgres",
      "payout_sse",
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
    const accounts: string[] = [];
    const notifications: ResourceChangeTarget[] = [];
    const listener = new PostgresResourceChangeListener({
      connectionString: postgres.databaseUrl,
      hub: {
        notify: (target) => {
          notifications.push(target);
        },
        wakeAll() {},
      },
    });
    let providerId: number;
    let app: Awaited<ReturnType<typeof buildApp>> | undefined;
    let hasher: ApiKeyHasher;
    let origin: string;
    let payout: Payout;
    let sessionId: string;
    let ownerToken: string;
    let outsiderToken: string;
    let apiKey: { id: string; token: string };
    const path = (merchantId = merchantIds[0], mode = "test", payoutId = payout.id) =>
      `/v1/merchants/${merchantId}/${mode}/payouts/${payoutId}/stream`;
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
          const safeguard = await provisionPaymentProviderSafeguardAccount(trx, {
            payment_provider_id: providerId,
            mode: scope.mode,
            currency: "MAD",
            actor,
          });
          const account = await trx
            .insertInto("accounts")
            .values({
              merchant_id: scope.merchant_id,
              holder_name: "Synthetic destination",
              rib_encrypted: Buffer.from("private-bank-ciphertext"),
              rib_last4: "0000",
            })
            .returning("id")
            .executeTakeFirstOrThrow();
          accounts.push(account.id);
          await trx
            .insertInto("account_verifications")
            .values({
              ...scope,
              account_id: account.id,
              payment_provider_id: providerId,
              method: "name_check",
              status: "verified",
              provider_reference: randomUUID(),
            })
            .execute();
          const available = await trx
            .selectFrom("ledger_accounts")
            .select("id")
            .where("wallet_id", "=", provisioned.wallet.id)
            .where("type", "=", "merchant_available")
            .executeTakeFirstOrThrow();
          // Synthetic opening journal; exercise ledger guards instead of editing cached balances.
          await postLedgerTransaction(trx, {
            ...scope,
            type: "adjustment",
            actor,
            idempotency_key: randomUUID(),
            reason: "test.synthetic_opening_balance",
            entries: [
              {
                account_id: safeguard.account.id,
                direction: "debit",
                amount_minor: 10_000n,
                currency: "MAD",
              },
              {
                account_id: available.id,
                direction: "credit",
                amount_minor: 10_000n,
                currency: "MAD",
              },
            ],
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
          permissions: ["payouts:read"],
          ttl_seconds: 3600,
        }),
      );
      if (!stored) throw new Error("Missing fixture API key");
      apiKey = { id: stored.id, token: generated.key };
      payout = await requestFixturePayout();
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
      if (errors.length) throw new AggregateError(errors, "Could not clean up payout SSE fixtures");
    }, 30_000);

    async function requestFixturePayout(index = 0) {
      const scope = scopes[index];
      const walletId = wallets[index];
      if (!scope || !walletId) throw new Error("Missing payout fixture scope");
      return (
        await db.transaction().execute((trx) =>
          requestPayout(trx, {
            ...scope,
            wallet_id: walletId,
            account_id: accounts[index] ?? "",
            fee_minor: 0n,
            amount_minor: 500n,
            currency: "MAD",
            idempotency_key: randomUUID(),
            actor,
          }),
        )
      ).payout;
    }

    async function submit() {
      return (
        await db.transaction().execute((trx) =>
          claimPayoutForProcessing(trx, {
            merchant_id: payout.merchant_id,
            mode: payout.mode,
            payout_id: payout.id,
            actor,
          }),
        )
      ).payout;
    }

    function target() {
      return { merchant_id: payout.merchant_id, mode: payout.mode, payout_id: payout.id, actor };
    }

    function outcome() {
      return {
        ...target(),
        payment_provider_id: providerId,
        provider_transfer_reference: `private-provider-${payout.id}`,
        amount_minor: payout.amount_minor,
        currency: payout.currency,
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
              if (data) return PayoutStreamEventSchema.parse(JSON.parse(data.slice(6)));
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

    it("streams only committed requested, processing and paid states with real payout journals", async () => {
      const stream = await openEvents();
      try {
        expect(await stream.next()).toMatchObject({
          type: "payout.snapshot",
          data: { payout: { id: payout.id, status: "requested" } },
        });
        const started = Date.now();
        const next = stream.next();
        await db.transaction().execute(async (trx) => {
          await claimPayoutForProcessing(trx, target());
          await new Promise((resolve) => setTimeout(resolve, 80));
          expect(notifications).toEqual([]);
        });
        expect(await next).toMatchObject({
          type: "payout.snapshot",
          data: { payout: { status: "processing" } },
        });
        expect(Date.now() - started).toBeLessThan(1500);
        await vi.waitFor(() => expect(notifications).toHaveLength(1));
        expect(notifications[0]).toEqual({
          resource: "payout",
          merchantId: payout.merchant_id,
          mode: payout.mode,
          resourceId: payout.id,
        });
        await db
          .transaction()
          .execute((trx) => confirmPayoutPaid(trx, { ...outcome(), paid_at: new Date() }));
        const terminal = await stream.next();
        expect(terminal).toMatchObject({
          type: "payout.snapshot",
          data: { payout: { status: "paid", amountMinor: "500", feeMinor: "0" } },
        });
        expect(JSON.stringify(terminal)).not.toContain("private-");
        expect(await stream.next()).toBeNull();
        const stored = await db
          .selectFrom("payouts")
          .select(["reservation_transaction_id", "completion_transaction_id"])
          .where("id", "=", payout.id)
          .executeTakeFirstOrThrow();
        expect(stored.reservation_transaction_id).toBeTruthy();
        expect(stored.completion_transaction_id).toBeTruthy();
      } finally {
        await stream.close();
      }
    });

    it("delivers no wakeup for a rolled-back claim", async () => {
      const stream = await openEvents();
      try {
        await stream.next();
        const rollback = new Error("Synthetic rollback");
        await expect(
          db.transaction().execute(async (trx) => {
            await claimPayoutForProcessing(trx, target());
            throw rollback;
          }),
        ).rejects.toBe(rollback);
        await new Promise((resolve) => setTimeout(resolve, 80));
        expect(notifications).toEqual([]);
        const stored = await db
          .selectFrom("payouts")
          .select("status")
          .where("id", "=", payout.id)
          .executeTakeFirstOrThrow();
        expect(stored.status).toBe("requested");
        await db.transaction().execute((trx) => cancelPayoutRequest(trx, target()));
        expect(await stream.next()).toMatchObject({
          type: "payout.snapshot",
          data: { payout: { status: "canceled" } },
        });
        expect(await stream.next()).toBeNull();
      } finally {
        await stream.close();
      }
    });

    it("keeps private submission updates quiet and reconnects to the persisted failed outcome", async () => {
      const stream = await openEvents();
      try {
        await stream.next();
        await submit();
        expect(await stream.next()).toMatchObject({
          type: "payout.snapshot",
          data: { payout: { status: "processing" } },
        });
        await vi.waitFor(() => expect(notifications).toHaveLength(1));
        notifications.length = 0;
        await db.transaction().execute((trx) => recordPayoutSubmission(trx, outcome()));
        await new Promise((resolve) => setTimeout(resolve, 80));
        expect(notifications).toEqual([]);
      } finally {
        await stream.close();
      }
      await db
        .transaction()
        .execute((trx) =>
          confirmPayoutFailed(trx, { ...outcome(), failure_code: "transfer_failed" }),
        );
      const resumed = await openEvents();
      try {
        const event = await resumed.next();
        expect(event).toMatchObject({
          type: "payout.snapshot",
          data: { payout: { id: payout.id, status: "failed" } },
        });
        expect(JSON.stringify(event)).not.toContain("private-");
        expect(await resumed.next()).toBeNull();
      } finally {
        await resumed.close();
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
        expect(response?.body).not.toContain("payout.snapshot");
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
            type: "payout.stream.error",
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

    it("detects membership revocation on fallback without a payout update", async () => {
      const stream = await openEvents();
      try {
        await stream.next();
        await db
          .deleteFrom("merchant_members")
          .where("merchant_id", "=", merchantIds[0])
          .where("user_id", "=", userIds[0])
          .execute();
        expect(await stream.next()).toEqual({
          type: "payout.stream.error",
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
