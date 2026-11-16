import { randomBytes, randomUUID } from "node:crypto";
import { getConfig } from "@software/config";
import { InvoiceStreamEventSchema } from "@software/contract";
import { createSecretToken } from "@software/crypto";
import {
  confirmPaymentSucceeded,
  createCheckoutSession,
  createInvoice,
  type DatabaseTransaction,
  finalizeInvoice,
  findActiveUserSessionById,
  findUserById,
  type Invoice,
  type Payment,
  prepareCheckoutPayment,
  provisionPaymentProviderReceivableAccount,
  provisionPaymentProviderSafeguardAccount,
  provisionWallet,
  recordInvoicePayment,
  updateInvoiceDraft,
  updateInvoiceMetadata,
  voidInvoice,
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
import { createInvoiceStreamReadService } from "../../../src/modules/invoices/reads.js";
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
        new Error("Invoice observation must not enqueue work"),
      );
      return queue;
    }),
  };
});

describe.skipIf(!adminUrl)(
  "invoice SSE with PostgreSQL, authenticated sessions and real captures",
  () => {
    const postgres = createIsolatedPostgres(
      adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres",
      "invoice_sse",
    );
    const { db } = postgres;
    const merchantId = randomUUID(),
      otherMerchantId = randomUUID();
    const userIds = [randomUUID(), randomUUID(), randomUUID()] as const;
    const scope = { merchant_id: merchantId, mode: "test" as const };
    const actor = { kind: "system", name: "api" } as const;
    const notifications: ResourceChangeTarget[] = [];
    const listener = new PostgresResourceChangeListener({
      connectionString: postgres.databaseUrl,
      hub: {
        notify(target) {
          if (target.resource === "invoice") notifications.push(target);
        },
        wakeAll() {},
      },
    });
    let app: Awaited<ReturnType<typeof buildApp>> | undefined;
    let encryption: ReturnType<typeof createInvoiceEncryption>;
    let origin: string, providerId: number, walletId: string;
    const customers = new Map<string, string>();
    let sessions: Array<{ id: string; token: string }>;
    const path = (id: string, merchant: string = merchantId, mode = "test") =>
      `/v1/merchants/${merchant}/${mode}/invoices/${id}/stream`;
    const headers = (index = 0) => ({ authorization: `Bearer ${sessions[index]?.token}` });
    const invoiceTarget = (invoice: Invoice) => ({
      merchant_id: invoice.merchant_id,
      mode: invoice.mode,
      invoice_id: invoice.id,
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
        const customer = await db
          .insertInto("customers")
          .values({ merchant_id: merchantId, mode })
          .returning("id")
          .executeTakeFirstOrThrow();
        customers.set(mode, customer.id);
      }
      const provider = await db
        .insertInto("payment_providers")
        .values({
          code: `invoice_${randomUUID().replaceAll("-", "")}`,
          name: "Synthetic provider",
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
        const wallet = await provisionWallet(trx, {
          ...scope,
          payment_provider_id: providerId,
          currency: "MAD",
        });
        if (!wallet) throw new Error("Missing fixture wallet");
        walletId = wallet.wallet.id;
        for (const provision of [
          provisionPaymentProviderReceivableAccount,
          provisionPaymentProviderSafeguardAccount,
        ])
          await provision(trx, {
            payment_provider_id: providerId,
            mode: "test",
            currency: "MAD",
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
      for (const close of [() => app?.close(), () => listener.close(), () => postgres.close()]) {
        try {
          await close();
        } catch (error) {
          errors.push(error);
        }
      }
      if (errors.length)
        throw new AggregateError(errors, "Could not clean up invoice SSE fixtures");
    }, 30_000);

    async function fresh(issued = true, mode: "test" | "live" = "test") {
      const customerId = customers.get(mode);
      if (!customerId) throw new Error("Missing fixture customer");
      const id = randomUUID();
      const target = { merchant_id: merchantId, mode, invoice_id: id };
      const ciphertext = await encryption.encryptDetails(target, {
        issuer: { name: "Private issuer fixture" },
        recipient: { name: "Private recipient fixture" },
      });
      const invoice = await db.transaction().execute(async (trx) => {
        const draft = await createInvoice(trx, {
          merchant_id: merchantId,
          mode,
          id,
          actor,
          customer_id: customerId,
          currency: "MAD",
          number: `INV-${id}`,
          tax_calculation: "manual",
          billing_details_encrypted: ciphertext,
          items: [{ description: "Synthetic item", quantity: 1, unit_amount_minor: 1000n }],
        });
        return issued ? finalizeInvoice(trx, { ...target, actor }) : draft;
      });
      if (issued)
        await vi.waitFor(() => expect(notifications.some((n) => n.resourceId === id)).toBe(true));
      return invoice;
    }
    async function prepare(invoice: Invoice) {
      return db.transaction().execute(async (trx) => {
        const hash = randomBytes(32).toString("hex");
        const session = await createCheckoutSession(trx, {
          ...scope,
          actor,
          invoice_id: invoice.id,
          wallet_id: walletId,
          public_token_hash: hash,
        });
        const result = await prepareCheckoutPayment(trx, {
          ...scope,
          actor,
          checkout_session_id: session.id,
          public_token_hash: hash,
          idempotency_key: randomUUID(),
        });
        return result.payment;
      });
    }
    async function capture(trx: DatabaseTransaction, invoice: Invoice, payment: Payment) {
      await confirmPaymentSucceeded(trx, {
        ...scope,
        actor,
        payment_id: payment.id,
        payment_provider_id: providerId,
        order_ref: payment.order_ref,
        amount_minor: payment.amount_minor,
        currency: "MAD",
        provider_transaction_reference: `synthetic-${payment.id}`,
        succeeded_at: new Date(),
        source: "payment_provider_callback",
      });
      return recordInvoicePayment(trx, { ...invoiceTarget(invoice), payment_id: payment.id });
    }
    async function ownerContext(): Promise<AuthContext> {
      const user = await findUserById(db, userIds[0]);
      const session = await findActiveUserSessionById(db, userIds[0], sessions[0]?.id ?? "");
      if (!user || !session) throw new Error("Missing fixture session");
      return {
        principal: { kind: "session", user, session },
        merchant: { merchantId, mode: "test", role: "owner" },
      };
    }
    async function open(invoice: Invoice, requestHeaders: Record<string, string> = headers()) {
      const controller = new AbortController();
      const response = await fetch(
        `${origin}${path(invoice.id, invoice.merchant_id, invoice.mode)}`,
        {
          headers: requestHeaders,
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        },
      );
      expect(response.status).toBe(200);
      const reader = response.body?.getReader();
      if (!reader) throw new Error("Missing SSE body");
      const decoder = new TextDecoder();
      let buffer = "";
      return {
        async next() {
          for (;;) {
            const end = buffer.indexOf("\n\n");
            if (end >= 0) {
              const block = buffer.slice(0, end);
              buffer = buffer.slice(end + 2);
              const data = block.split("\n").find((line) => line.startsWith("data: "));
              if (data) return InvoiceStreamEventSchema.parse(JSON.parse(data.slice(6)));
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

    it("observes a committed managed capture, stays open after payment, and deduplicates receipt replay", async () => {
      const invoice = await fresh(),
        payment = await prepare(invoice);
      const stream = await open(invoice);
      try {
        expect(await stream.next()).toMatchObject({
          type: "invoice.snapshot",
          data: {
            invoice: { status: "open" },
            balance: { capturedMinor: "0", remainingMinor: "1000" },
          },
        });
        notifications.length = 0;
        const started = Date.now(),
          next = stream.next();
        await db.transaction().execute((trx) => capture(trx, invoice, payment));
        const paid = await next;
        expect(paid).toMatchObject({
          type: "invoice.snapshot",
          data: {
            invoice: { status: "paid" },
            balance: { capturedMinor: "1000", remainingMinor: "0" },
          },
        });
        expect(Date.now() - started).toBeLessThan(1500);
        expect(JSON.stringify(paid)).not.toMatch(
          /billingDetails|billing_details_encrypted|Private issuer|Private recipient|capture_transaction_id/,
        );
        await vi.waitFor(() =>
          expect(notifications.filter((n) => n.resourceId === invoice.id)).toEqual([
            { resource: "invoice", merchantId, mode: "test", resourceId: invoice.id },
          ]),
        );
        notifications.length = 0;
        const replay = await db
          .transaction()
          .execute((trx) =>
            recordInvoicePayment(trx, { ...invoiceTarget(invoice), payment_id: payment.id }),
          );
        expect(replay.replayed).toBe(true);
        let ended = false;
        const later = stream.next().then((event) => {
          ended = true;
          return event;
        });
        await new Promise((resolve) => setTimeout(resolve, 80));
        expect(ended).toBe(false);
        expect(notifications.filter((n) => n.resourceId === invoice.id)).toEqual([]);
        await db.transaction().execute((trx) =>
          updateInvoiceMetadata(trx, {
            ...invoiceTarget(invoice),
            metadata: { reconciled: true },
          }),
        );
        expect(await later).toMatchObject({
          type: "invoice.snapshot",
          data: { invoice: { status: "paid", metadata: { reconciled: true } } },
        });
      } finally {
        await stream.close();
      }
    });

    it("routes real receipt insertions to their invoice independently of invoice-row hints", async () => {
      const invoice = await fresh(),
        payment = await prepare(invoice);
      const stream = await open(invoice);
      try {
        await stream.next();
        notifications.length = 0;
        const next = stream.next();
        void next.catch(() => {});
        await db.transaction().execute(async (trx) => {
          // Disable only the other wakeup source; every billing/ledger guard stays active.
          await sql`ALTER TABLE public.invoices DISABLE TRIGGER invoices_notify_resource_change`.execute(
            trx,
          );
          await capture(trx, invoice, payment);
          await sql`SET CONSTRAINTS ALL IMMEDIATE`.execute(trx);
          await sql`ALTER TABLE public.invoices ENABLE TRIGGER invoices_notify_resource_change`.execute(
            trx,
          );
        });
        expect(await next).toMatchObject({
          type: "invoice.snapshot",
          data: { balance: { capturedMinor: "1000" } },
        });
        await vi.waitFor(() =>
          expect(notifications.filter((n) => n.resourceId === invoice.id)).toEqual([
            { resource: "invoice", merchantId, mode: "test", resourceId: invoice.id },
          ]),
        );
      } finally {
        await stream.close();
      }
    });

    it("suppresses rolled-back capture wakeups and observes the subsequent committed result", async () => {
      const invoice = await fresh(),
        payment = await prepare(invoice);
      const stream = await open(invoice);
      try {
        await stream.next();
        notifications.length = 0;
        const rollback = new Error("Synthetic rollback");
        await expect(
          db.transaction().execute(async (trx) => {
            await capture(trx, invoice, payment);
            throw rollback;
          }),
        ).rejects.toBe(rollback);
        await new Promise((resolve) => setTimeout(resolve, 80));
        expect(notifications.filter((n) => n.resourceId === invoice.id)).toEqual([]);
        const next = stream.next();
        await db.transaction().execute(async (trx) => {
          await capture(trx, invoice, payment);
          await new Promise((resolve) => setTimeout(resolve, 80));
          expect(notifications.filter((n) => n.resourceId === invoice.id)).toEqual([]);
        });
        expect(await next).toMatchObject({
          type: "invoice.snapshot",
          data: { invoice: { status: "paid" } },
        });
      } finally {
        await stream.close();
      }
    });

    it("uses one consistent invoice/balance snapshot during concurrent draft edits", async () => {
      const invoice = await fresh(false),
        context = await ownerContext();
      const writer = await db.startTransaction().execute();
      let committed = false;
      let reading:
        | ReturnType<ReturnType<typeof createInvoiceStreamReadService>["getSnapshot"]>
        | undefined;
      try {
        await sql`LOCK TABLE public.invoice_payments IN ACCESS EXCLUSIVE MODE`.execute(writer);
        reading = createInvoiceStreamReadService({ db }).getSnapshot(
          context,
          invoice.id,
          new AbortController().signal,
        );
        void reading.catch(() => {});
        await vi.waitFor(async () => {
          const blocked = await sql<{
            count: string;
          }>`SELECT count(*)::text AS count FROM pg_catalog.pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%invoice_payments%'`.execute(
            db,
          );
          expect(Number(blocked.rows[0]?.count)).toBeGreaterThan(0);
        });
        await updateInvoiceDraft(writer, { ...invoiceTarget(invoice), discount_minor: 100n });
        await writer.commit().execute();
        committed = true;
        expect(await reading).toMatchObject({
          invoice: { totalMinor: "1000" },
          balance: { totalMinor: "1000", remainingMinor: "1000" },
        });
        expect(
          await createInvoiceStreamReadService({ db }).getSnapshot(
            context,
            invoice.id,
            new AbortController().signal,
          ),
        ).toMatchObject({ invoice: { totalMinor: "900" }, balance: { totalMinor: "900" } });
      } finally {
        if (!committed) await writer.rollback().execute();
        await reading?.catch(() => {});
      }
    }, 10_000);

    it("enforces merchant and mode scope and permits viewer cookie sessions", async () => {
      const invoice = await fresh();
      if (!app) throw new Error("Missing fixture app");
      for (const request of [
        { url: path(invoice.id, otherMerchantId), headers: headers() },
        { url: path(invoice.id, merchantId, "live"), headers: headers() },
        { url: path(invoice.id), headers: headers(2) },
      ]) {
        const response = await app.inject(request);
        expect(response.statusCode).toBe(404);
        expect(response.body).not.toContain("event:");
      }
      expect((await app.inject({ url: path(invoice.id) })).statusCode).toBe(401);
      const stream = await open(invoice, {
        cookie: `software_session=${sessions[1]?.token}`,
        "x-session-id": sessions[1]?.id ?? "",
      });
      try {
        expect(await stream.next()).toMatchObject({
          type: "invoice.snapshot",
          data: { invoice: { id: invoice.id } },
        });
      } finally {
        await stream.close();
      }
    });

    it.each(["session", "membership"])("closes a stream after %s revocation", async (kind) => {
      const invoice = await fresh(),
        stream = await open(invoice);
      try {
        await stream.next();
        if (kind === "session")
          await db
            .updateTable("auth_sessions")
            .set({ revoked_at: sql<Date>`statement_timestamp()` })
            .where("id", "=", sessions[0]?.id ?? "")
            .execute();
        else
          await db
            .deleteFrom("merchant_members")
            .where("merchant_id", "=", merchantId)
            .where("user_id", "=", userIds[0])
            .execute();
        const next = stream.next();
        await db
          .transaction()
          .execute((trx) =>
            updateInvoiceMetadata(trx, { ...invoiceTarget(invoice), metadata: { changed: true } }),
          );
        expect(await next).toEqual({
          type: "invoice.stream.error",
          data: { code: "access_denied" },
        });
        expect(await stream.next()).toBeNull();
      } finally {
        await stream.close();
        if (kind === "membership")
          await db
            .insertInto("merchant_members")
            .values({ merchant_id: merchantId, user_id: userIds[0], role: "owner" })
            .onConflict((oc) => oc.doNothing())
            .execute();
      }
    });

    it("continues observing void invoices and routes live-mode updates correctly", async () => {
      const invoice = await fresh(true, "live");
      await db.transaction().execute((trx) => voidInvoice(trx, invoiceTarget(invoice)));
      const stream = await open(invoice);
      try {
        expect(await stream.next()).toMatchObject({
          type: "invoice.snapshot",
          data: { invoice: { status: "void", mode: "live" } },
        });
        const next = stream.next();
        await db.transaction().execute((trx) =>
          updateInvoiceMetadata(trx, {
            ...invoiceTarget(invoice),
            metadata: { reconciliation: "pending" },
          }),
        );
        expect(await next).toMatchObject({
          type: "invoice.snapshot",
          data: {
            invoice: { status: "void", mode: "live", metadata: { reconciliation: "pending" } },
          },
        });
        await vi.waitFor(() =>
          expect(
            notifications.some(
              (n) => n.resourceId === invoice.id && n.resource === "invoice" && n.mode === "live",
            ),
          ).toBe(true),
        );
      } finally {
        await stream.close();
      }
    });
  },
);
