import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { PaymentCallbackVerification } from "@atlas/contract";
import { type Kysely, sql, type Transaction } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import { createDatabase } from "../../src/client/index.js";
import type { Database } from "../../src/client/types.js";
import { listMerchantAuditLogs } from "../../src/repositories/audit-logs/queries.js";
import {
  CALLBACK_RETRY_SCHEDULE_SECONDS,
  claimPendingPaymentProviderCallbacks,
  getPaymentProviderCallbackBacklog,
  MAX_CALLBACK_ATTEMPTS,
  MAX_CALLBACK_BODY_BYTES,
  markPaymentProviderCallbackProcessed,
  recordPaymentProviderCallback,
  recordPaymentProviderCallbackFailure,
  rejectPaymentProviderCallback,
  requeuePaymentProviderCallback,
} from "../../src/repositories/callbacks/index.js";
import {
  attachCheckoutPayment,
  cancelCheckoutSession,
  completeCheckoutSession,
  createCheckoutSession,
  expireCheckoutSession,
  expireCheckoutSessions,
  findCheckoutSessionByTokenHash,
  findPublicCheckoutSessionByTokenHash,
  lockCheckoutSessionForPayment,
  prepareCheckoutPayment,
  recordCheckoutPaymentRedirect,
} from "../../src/repositories/checkout/index.js";
import {
  beginIdempotentRequest,
  completeIdempotentRequest,
  findIdempotencyRecord,
  pruneIdempotencyKeys,
  releaseIdempotentRequest,
} from "../../src/repositories/idempotency/index.js";
import {
  changeMonitoringAlertStatus,
  listMonitoringAlertQueue,
  raiseMonitoringAlert,
} from "../../src/repositories/monitoring-alerts/index.js";
import {
  appendOutboxEvent,
  claimUnpublishedOutboxEvents,
  listMerchantOutboxEvents,
  listUnrelayedOutboxEvents,
  lockOutboxEventForPublication,
  markOutboxEventsPublished,
  markOutboxEventsRelayed,
} from "../../src/repositories/outbox/index.js";
import {
  createPaymentLink,
  deactivatePaymentLink,
  findPublicPaymentLinkBySlug,
  reactivatePaymentLink,
} from "../../src/repositories/payment-links/index.js";
import { provisionPaymentProviderReceivableAccount } from "../../src/repositories/receivable-accounts/index.js";
import { provisionWallet } from "../../src/repositories/wallets/index.js";
import {
  claimDueWebhookDeliveries,
  createWebhookEndpoint,
  disableWebhookEndpoint,
  enableWebhookEndpoint,
  enqueueWebhookDeliveries,
  MAX_ACTIVE_WEBHOOK_ENDPOINTS,
  MAX_WEBHOOK_DELIVERY_ATTEMPTS,
  recordWebhookDeliveryFailed,
  recordWebhookDeliverySucceeded,
  retryWebhookDelivery,
  rotateWebhookEndpointSecret,
} from "../../src/repositories/webhooks/index.js";

const STAFF = { kind: "user", id: "99999999-9999-4999-8999-999999999999" } as const;
const API = { kind: "system", name: "api" } as const;
const hash = (seed: string) => sql<string>`encode(sha256(${seed}::bytea), 'hex')`;

class Rollback extends Error {}

describe.skipIf(!process.env.DATABASE_URL)("integration repositories", () => {
  const db: Kysely<Database> = createDatabase({ DATABASE_URL: process.env.DATABASE_URL ?? "" });
  afterAll(() => db.destroy());

  async function inRollback(fn: (trx: Transaction<Database>) => Promise<void>): Promise<void> {
    try {
      await db.transaction().execute(async (trx) => {
        await fn(trx);
        throw new Rollback();
      });
    } catch (error) {
      if (error instanceof Rollback) return;
      throw error;
    }
    throw new Error("transaction unexpectedly committed");
  }

  async function digest(trx: Transaction<Database>, seed: string): Promise<string> {
    const { rows } = await sql<{ value: string }>`SELECT ${hash(seed)} AS value`.execute(trx);
    return rows[0]?.value ?? "";
  }

  async function seed(trx: Transaction<Database>, status: "approved" | "draft" = "approved") {
    const merchant = randomUUID();
    const other = randomUUID();
    for (const id of [merchant, other]) {
      await trx
        .insertInto("merchants")
        .values({
          id,
          type: "auto_entrepreneur",
          status: id === merchant ? status : "approved",
          legal_name: "Test Merchant",
          display_name: "Test Shop",
          ae_number: `AE-${id.slice(0, 8)}`,
        })
        .execute();
    }
    const paymentProviders = [];
    for (const code of ["a", "b"]) {
      paymentProviders.push(
        await trx
          .insertInto("payment_providers")
          .values({
            code: `test_${code}_${randomBytes(4).toString("hex")}`,
            name: "Test paymentProvider",
            active: true,
          })
          .returning("id")
          .executeTakeFirstOrThrow(),
      );
    }
    const paymentProviderId = paymentProviders[0]?.id ?? 0;
    const wallet = randomUUID();
    const paymentProvider = randomUUID();
    await trx
      .insertInto("wallets")
      .values({
        id: wallet,
        merchant_id: merchant,
        tier: "level_1",
        payment_provider_id: paymentProviderId,
      })
      .execute();
    await trx
      .insertInto("provider_accounts")
      .values({
        id: paymentProvider,
        merchant_id: merchant,
        payment_provider_id: paymentProviderId,
        external_merchant_id: "EXT-1",
        active: true,
      })
      .execute();
    const otherWallet = randomUUID();
    await trx
      .insertInto("wallets")
      .values({
        id: otherWallet,
        merchant_id: other,
        tier: "level_1",
        payment_provider_id: paymentProviderId,
      })
      .execute();
    async function payment(amount = 25000n, linkId: string | null = null) {
      const id = randomUUID();
      await trx
        .insertInto("payments")
        .values({
          id,
          merchant_id: merchant,
          payment_provider_id: paymentProviderId,
          amount_minor: amount,
          order_ref: `ORD-${id.slice(0, 8)}`,
          wallet_id: wallet,
          provider_account_id: paymentProvider,
          payment_link_id: linkId,
          idempotency_key: `payment:${id}`,
          request_hash: "a".repeat(64),
        })
        .execute();
      return id;
    }
    return {
      merchant,
      other,
      paymentProviderId,
      otherPaymentProviderId: paymentProviders[1]?.id ?? 0,
      wallet,
      otherWallet,
      payment,
      scope: { merchant_id: merchant },
    };
  }

  // Bypasses payment triggers to put a fixture payment in a terminal state.
  // Needs a superuser connection; tests using it are skipped otherwise.
  async function forcePaymentStatus(
    trx: Transaction<Database>,
    paymentId: string,
    status: "succeeded" | "failed",
  ): Promise<boolean> {
    try {
      await sql`SET LOCAL session_replication_role = replica`.execute(trx);
    } catch {
      return false;
    }
    await trx.updateTable("payments").set({ status }).where("id", "=", paymentId).execute();
    await sql`SET LOCAL session_replication_role = origin`.execute(trx);
    return true;
  }

  describe("callback inbox", () => {
    type VerifiedCallback = Extract<PaymentCallbackVerification, { kind: "verified" }>;
    type RejectedKind = Exclude<PaymentCallbackVerification["kind"], "verified">;

    // What a gateway adapter returns after authenticating a successful payment notification.
    const succeeded = (
      orderRef: string,
      dedupeKey: string,
      amountMinor = "25000",
    ): VerifiedCallback => ({
      kind: "verified",
      callback: {
        version: 1,
        dedupeKey,
        orderRef,
        amountMinor,
        currency: "MAD",
        providerTransactionReference: "TX1",
        status: "succeeded",
        succeededAt: null,
      },
    });

    async function orderRefOf(trx: Transaction<Database>, paymentId: string): Promise<string> {
      const payment = await trx
        .selectFrom("payments")
        .select("order_ref")
        .where("id", "=", paymentId)
        .executeTakeFirstOrThrow();
      return payment.order_ref;
    }

    it("deduplicates paymentProvider retries and reports payload drift", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const paymentId = await s.payment();
        const orderRef = await orderRefOf(trx, paymentId);
        const input = {
          payment_provider_id: s.paymentProviderId,
          payment_id: paymentId,
          raw_body: `oid=${orderRef}&ProcReturnCode=00&amount=250.00`,
          verification: succeeded(orderRef, `${orderRef}:00:TX1`),
        };
        const first = await recordPaymentProviderCallback(trx, input);
        expect(first).toMatchObject({ duplicate: false, payload_matches: true });
        expect(first.callback).toMatchObject({
          payment_id: paymentId,
          dedupe_key: `${orderRef}:00:TX1`,
          signature_valid: true,
          processed_at: null,
          process_error: null,
          attempts: 0,
        });
        const retry = await recordPaymentProviderCallback(trx, input);
        expect(retry).toMatchObject({ duplicate: true, payload_matches: true });
        expect(retry.callback.id).toBe(first.callback.id);
        const drift = await recordPaymentProviderCallback(trx, {
          ...input,
          raw_body: `oid=${orderRef}&ProcReturnCode=00&amount=250.01`,
          verification: succeeded(orderRef, `${orderRef}:00:TX1`, "25001"),
        });
        expect(drift).toMatchObject({ duplicate: true, payload_matches: false });
        expect(drift.callback.id).toBe(first.callback.id);

        // Drift is reported, never written over the first notification.
        const stored = await trx
          .selectFrom("payment_provider_callbacks")
          .select(["id", "normalized_payload", "body_sha256"])
          .where("payment_provider_id", "=", s.paymentProviderId)
          .execute();
        expect(stored).toEqual([
          {
            id: first.callback.id,
            normalized_payload: input.verification.callback,
            body_sha256: first.callback.body_sha256,
          },
        ]);
      }));

    it("keeps invalid signatures and unusable callbacks terminal and unable to occupy a dedupe key", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const paymentId = await s.payment();
        const orderRef = await orderRefOf(trx, paymentId);
        const dedupeKey = `${orderRef}:00:TX1`;
        const refuse = (kind: RejectedKind, signatureValid = false) =>
          recordPaymentProviderCallback(trx, {
            payment_provider_id: s.paymentProviderId,
            payment_id: paymentId,
            raw_body: `oid=${orderRef}&ProcReturnCode=00&TransId=TX1`,
            verification: kind === "invalid_signature" ? { kind } : { kind, signatureValid },
          });
        const forged = await refuse("invalid_signature");
        expect(forged).toMatchObject({ duplicate: false, payload_matches: false });
        expect(forged.callback).toMatchObject({
          signature_valid: false,
          process_error: "invalid_signature",
          payment_id: null,
        });
        // A replayed forgery gets a fresh random key instead of deduplicating.
        const replayed = await refuse("invalid_signature");
        expect(replayed.duplicate).toBe(false);
        const invalidPayload = await refuse("invalid_payload");
        const unsupportedEvent = await refuse("unsupported_event");
        expect(invalidPayload.callback).toMatchObject({
          process_error: "invalid_payload",
          signature_valid: false,
        });
        expect(unsupportedEvent.callback).toMatchObject({
          process_error: "unsupported_event",
          signature_valid: false,
        });

        const signedInvalidPayload = await refuse("invalid_payload", true);
        const signedUnsupportedEvent = await refuse("unsupported_event", true);
        expect(signedInvalidPayload.callback.signature_valid).toBe(true);
        expect(signedUnsupportedEvent.callback.signature_valid).toBe(true);

        const terminal = [
          forged,
          replayed,
          invalidPayload,
          unsupportedEvent,
          signedInvalidPayload,
          signedUnsupportedEvent,
        ].map((r) => r.callback);
        for (const callback of terminal) {
          expect(callback.dedupe_key).toMatch(/^rejected:/);
          expect(callback.processed_at).not.toBeNull();
          expect(callback.next_attempt_at).toBeNull();
        }
        expect(new Set(terminal.map((c) => c.dedupe_key)).size).toBe(terminal.length);

        const genuine = await recordPaymentProviderCallback(trx, {
          payment_provider_id: s.paymentProviderId,
          payment_id: paymentId,
          raw_body: "genuine",
          verification: succeeded(orderRef, dedupeKey),
        });
        expect(genuine).toMatchObject({ duplicate: false, payload_matches: true });
        const claimed = await claimPendingPaymentProviderCallbacks(trx, {
          payment_provider_id: s.paymentProviderId,
          limit: 20,
        });
        expect(claimed.map((c) => [c.id, c.dedupe_key])).toEqual([
          [genuine.callback.id, dedupeKey],
        ]);

        for (const { id } of terminal) {
          await expect(
            markPaymentProviderCallbackProcessed(trx, { callback_id: id }),
          ).rejects.toMatchObject({ code: "callback_not_found" });
          await expect(
            recordPaymentProviderCallbackFailure(trx, { callback_id: id, error_code: "retry" }),
          ).rejects.toMatchObject({ code: "callback_not_found" });
          await expect(
            requeuePaymentProviderCallback(trx, { callback_id: id, actor: STAFF }),
          ).rejects.toMatchObject({ code: "callback_not_found" });
        }
      }));

    it("refuses malformed verifications, reserved dedupe keys and oversized bodies", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const paymentId = await s.payment();
        const orderRef = await orderRefOf(trx, paymentId);
        const valid = {
          payment_provider_id: s.paymentProviderId,
          payment_id: paymentId,
          raw_body: `oid=${orderRef}&ProcReturnCode=00`,
          verification: succeeded(orderRef, `${orderRef}:00:TX1`),
        };
        // The repository re-validates the adapter result instead of trusting its static type.
        await expect(
          recordPaymentProviderCallback(trx, {
            ...valid,
            verification: {
              kind: "verified",
              callback: { ...valid.verification.callback, dedupeKey: "not printable" },
            },
          }),
        ).rejects.toThrow(RangeError);
        // The rejected-row namespace can never be claimed by a verified callback.
        await expect(
          recordPaymentProviderCallback(trx, {
            ...valid,
            verification: succeeded(orderRef, "rejected:spoofed"),
          }),
        ).rejects.toThrow(RangeError);
        // The limit counts UTF-8 bytes, not characters.
        await expect(
          recordPaymentProviderCallback(trx, {
            ...valid,
            raw_body: "é".repeat(MAX_CALLBACK_BODY_BYTES / 2 + 1),
          }),
        ).rejects.toThrow(RangeError);
        expect(
          await trx
            .selectFrom("payment_provider_callbacks")
            .select("id")
            .where("payment_provider_id", "=", s.paymentProviderId)
            .execute(),
        ).toEqual([]);

        const atLimit = await recordPaymentProviderCallback(trx, {
          ...valid,
          raw_body: "x".repeat(MAX_CALLBACK_BODY_BYTES),
        });
        expect(atLimit.callback.body_bytes).toBe(MAX_CALLBACK_BODY_BYTES);
      }));

    it("processes, rejects and requeues with ownership checks", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const paymentId = await s.payment();
        const otherPaymentId = await s.payment();
        const orderRef = await orderRefOf(trx, paymentId);
        const record = (key: string, paymentProvider = s.paymentProviderId, ref = orderRef) =>
          recordPaymentProviderCallback(trx, {
            payment_provider_id: paymentProvider,
            payment_id: paymentId,
            raw_body: key,
            verification: succeeded(ref, key),
          });
        // The payment must belong to the recording provider and carry the reported order.
        await expect(record("x", s.otherPaymentProviderId)).rejects.toMatchObject({
          code: "payment_mismatch",
        });
        await expect(
          record("y", s.paymentProviderId, await orderRefOf(trx, otherPaymentId)),
        ).rejects.toMatchObject({ code: "payment_mismatch" });

        const a = await record("a");
        const b = await record("b");
        const processed = await markPaymentProviderCallbackProcessed(trx, {
          callback_id: a.callback.id,
          payment_id: paymentId,
        });
        expect(processed).toMatchObject({ payment_id: paymentId, process_error: null });
        expect(processed.processed_at).not.toBeNull();
        await expect(
          markPaymentProviderCallbackProcessed(trx, { callback_id: a.callback.id }),
        ).rejects.toMatchObject({ code: "callback_not_found" });
        await expect(
          markPaymentProviderCallbackProcessed(trx, {
            callback_id: b.callback.id,
            payment_id: otherPaymentId,
          }),
        ).rejects.toMatchObject({ code: "payment_mismatch" });

        const rejected = await rejectPaymentProviderCallback(trx, {
          callback_id: b.callback.id,
          error_code: "unknown_order_ref",
        });
        expect(rejected.process_error).toBe("unknown_order_ref");
        expect(rejected.processed_at).not.toBeNull();
        await expect(
          rejectPaymentProviderCallback(trx, {
            callback_id: b.callback.id,
            error_code: "unknown_order_ref",
          }),
        ).rejects.toMatchObject({ code: "callback_not_found" });
        expect(
          (
            await getPaymentProviderCallbackBacklog(trx, {
              payment_provider_id: s.paymentProviderId,
            })
          ).pending,
        ).toBe(0n);

        // Successfully processed callbacks are not requeueable; rejected ones are.
        await expect(
          requeuePaymentProviderCallback(trx, { callback_id: a.callback.id, actor: STAFF }),
        ).rejects.toMatchObject({ code: "callback_not_found" });
        const requestId = randomUUID();
        const requeued = await requeuePaymentProviderCallback(trx, {
          callback_id: b.callback.id,
          actor: STAFF,
          request_id: requestId,
        });
        expect(requeued).toMatchObject({
          processed_at: null,
          process_error: null,
          attempts: 0,
          payment_id: paymentId,
        });
        expect(
          (
            await getPaymentProviderCallbackBacklog(trx, {
              payment_provider_id: s.paymentProviderId,
            })
          ).pending,
        ).toBe(1n);
        const audit = await trx
          .selectFrom("audit_logs")
          .select(["action", "data"])
          .where("action", "=", "payment_provider_callback.requeued")
          .where("target", "=", `payment_provider:${s.paymentProviderId}`)
          .executeTakeFirstOrThrow();
        expect(audit.data).toEqual({
          callback_id: b.callback.id.toString(),
          request_id: requestId,
        });

        // Processing without an explicit payment keeps the link made at recording.
        const reprocessed = await markPaymentProviderCallbackProcessed(trx, {
          callback_id: b.callback.id,
        });
        expect(reprocessed.payment_id).toBe(paymentId);
      }));

    it("backs off failing callbacks and dead-letters them after the last attempt", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const paymentId = await s.payment();
        const { callback } = await recordPaymentProviderCallback(trx, {
          payment_provider_id: s.paymentProviderId,
          payment_id: paymentId,
          raw_body: "poison",
          verification: succeeded(await orderRefOf(trx, paymentId), "poison"),
        });
        const claim = async () =>
          (
            await claimPendingPaymentProviderCallbacks(trx, {
              payment_provider_id: s.paymentProviderId,
            })
          ).map((c) => c.id);
        expect(await claim()).toEqual([callback.id]);

        const failed = await recordPaymentProviderCallbackFailure(trx, {
          callback_id: callback.id,
          error_code: "payment_not_found",
        });
        expect(failed).toMatchObject({
          attempts: 1,
          processed_at: null,
          process_error: "payment_not_found",
        });
        // The first retry waits the first step of the schedule.
        const receivedAt = callback.received_at.getTime();
        expect(failed.next_attempt_at?.getTime()).toBeGreaterThanOrEqual(
          receivedAt + CALLBACK_RETRY_SCHEDULE_SECONDS[0] * 1000,
        );
        expect(failed.next_attempt_at?.getTime()).toBeLessThan(
          receivedAt + CALLBACK_RETRY_SCHEDULE_SECONDS[1] * 1000,
        );
        expect(await claim()).toEqual([]);

        await trx
          .updateTable("payment_provider_callbacks")
          .set({ attempts: MAX_CALLBACK_ATTEMPTS - 1, next_attempt_at: new Date(0) })
          .where("id", "=", callback.id)
          .execute();
        expect(await claim()).toEqual([callback.id]);
        const dead = await recordPaymentProviderCallbackFailure(trx, {
          callback_id: callback.id,
          error_code: "payment_not_found",
        });
        expect(dead).toMatchObject({
          attempts: MAX_CALLBACK_ATTEMPTS,
          process_error: "payment_not_found",
          next_attempt_at: null,
        });
        expect(dead.processed_at).not.toBeNull();
        expect(await claim()).toEqual([]);
        await expect(
          recordPaymentProviderCallbackFailure(trx, {
            callback_id: callback.id,
            error_code: "payment_not_found",
          }),
        ).rejects.toMatchObject({ code: "callback_not_found" });

        const requeued = await requeuePaymentProviderCallback(trx, {
          callback_id: callback.id,
          actor: STAFF,
        });
        expect(requeued).toMatchObject({
          attempts: 0,
          next_attempt_at: null,
          processed_at: null,
          process_error: null,
        });
        expect(await claim()).toEqual([callback.id]);
      }));

    it("retains only technical metadata for rejected and verified bodies", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const paymentId = await s.payment();
        const orderRef = await orderRefOf(trx, paymentId);
        const body = JSON.stringify({
          card_number: "SYNTHETIC_CARD_MARKER",
          identity_image: "SYNTHETIC_ID_MARKER",
          text: "é".repeat(100_000),
        });
        const fingerprint = {
          body_sha256: createHash("sha256").update(body, "utf8").digest("hex"),
          body_bytes: Buffer.byteLength(body, "utf8"),
        };
        const verification = succeeded(orderRef, `${orderRef}:00:TX1`);
        const rejected = await recordPaymentProviderCallback(trx, {
          payment_provider_id: s.paymentProviderId,
          payment_id: paymentId,
          raw_body: body,
          verification: { kind: "invalid_signature" },
        });
        const verified = await recordPaymentProviderCallback(trx, {
          payment_provider_id: s.paymentProviderId,
          payment_id: paymentId,
          raw_body: body,
          verification,
        });
        expect(rejected.callback).toMatchObject(fingerprint);
        expect(verified.callback).toMatchObject(fingerprint);

        const stored = await trx
          .selectFrom("payment_provider_callbacks")
          .selectAll()
          .where("id", "in", [rejected.callback.id, verified.callback.id])
          .orderBy("id")
          .execute();
        expect(stored).toMatchObject([
          { ...fingerprint, raw_body: "", headers: {}, normalized_payload: null, payment_id: null },
          {
            ...fingerprint,
            raw_body: "",
            headers: {},
            normalized_payload: verification.callback,
            payment_id: paymentId,
          },
        ]);
        expect(
          JSON.stringify(stored, (_key, value: unknown) =>
            typeof value === "bigint" ? value.toString() : value,
          ),
        ).not.toContain("SYNTHETIC_");
      }));
  });

  describe("outbox", () => {
    it("appends, validates, lists and publishes", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const event = await appendOutboxEvent(trx, {
          ...s.scope,
          type: "payment.succeeded",
          data: { id: "pay_1", amount_minor: "25000" },
        });
        await expect(
          appendOutboxEvent(trx, { ...s.scope, type: "payment.exploded" as never, data: {} }),
        ).rejects.toThrow(RangeError);
        await expect(
          appendOutboxEvent(trx, {
            ...s.scope,
            type: "payment.created",
            data: { amount: 1n } as never,
          }),
        ).rejects.toThrow(/JSON-serializable/);

        const page = await listMerchantOutboxEvents(trx, { ...s.scope, limit: 10 });
        expect(page.items.map((e) => e.id)).toContain(event.id);
        const claimed = await claimUnpublishedOutboxEvents(trx, { limit: 500 });
        expect(claimed.map((e) => e.id)).toContain(event.id);
        expect(await markOutboxEventsPublished(trx, [event.id])).toBe(1n);
        expect(await markOutboxEventsPublished(trx, [event.id])).toBe(0n);
      }));

    it("lets concurrent publishers claim disjoint batches", async () => {
      const merchant = randomUUID();
      await db
        .insertInto("merchants")
        .values({
          id: merchant,
          type: "auto_entrepreneur",
          status: "approved",
          legal_name: "Concurrency",
          display_name: "Concurrency",
          ae_number: "AE-CONC",
        })
        .execute();
      try {
        await db.transaction().execute(async (trx) => {
          for (let i = 0; i < 6; i++) {
            await appendOutboxEvent(trx, {
              merchant_id: merchant,
              type: "payment.created",
              data: { i },
            });
          }
        });
        const ids = (
          await db.selectFrom("events").select("id").where("merchant_id", "=", merchant).execute()
        ).map((e) => e.id);

        let releaseFirst: () => void = () => undefined;
        const hold = new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
        let firstClaimed: string[] = [];
        const first = db.transaction().execute(async (trx) => {
          firstClaimed = (await claimUnpublishedOutboxEvents(trx, { limit: 3 }))
            .filter((e) => ids.includes(e.id))
            .map((e) => e.id);
          await hold;
        });
        await new Promise((resolve) => setTimeout(resolve, 100));
        const secondClaimed = await db
          .transaction()
          .execute(async (trx) =>
            (await claimUnpublishedOutboxEvents(trx, { limit: 500 }))
              .filter((e) => ids.includes(e.id))
              .map((e) => e.id),
          );
        releaseFirst();
        await first;
        expect(firstClaimed.length).toBeGreaterThan(0);
        expect(secondClaimed.filter((id) => firstClaimed.includes(id))).toEqual([]);
      } finally {
        await db.deleteFrom("events").where("merchant_id", "=", merchant).execute();
        await db.deleteFrom("merchants").where("id", "=", merchant).execute();
      }
    });
    it("claims only unpublished events older than the given age", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const append = () =>
          appendOutboxEvent(trx, { ...s.scope, type: "payment.succeeded", data: { id: "pay_1" } });
        const fresh = await append();
        const stale = await append();
        await trx
          .updateTable("events")
          .set({ created_at: sql<Date>`timestamptz '2000-01-01'` })
          .where("id", "=", stale.id)
          .execute();

        const claimed = (
          await claimUnpublishedOutboxEvents(trx, { limit: 500, older_than_seconds: 120 })
        ).map((e) => e.id);
        expect(claimed).toContain(stale.id);
        expect(claimed).not.toContain(fresh.id);
        await expect(claimUnpublishedOutboxEvents(trx, { older_than_seconds: -1 })).rejects.toThrow(
          RangeError,
        );
      }));
    it("locks one event only within its merchant", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const event = await appendOutboxEvent(trx, {
          ...s.scope,
          type: "payment.succeeded",
          data: { id: "pay_1" },
        });

        expect(
          await lockOutboxEventForPublication(trx, { ...s.scope, event_id: event.id }),
        ).toMatchObject({ id: event.id, published_at: null });
        expect(
          await lockOutboxEventForPublication(trx, { merchant_id: s.other, event_id: event.id }),
        ).toBeUndefined();
      }));
    it("relays each event once, independently of webhook publication", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const event = await appendOutboxEvent(trx, {
          ...s.scope,
          type: "payment.succeeded",
          data: { id: "pay_1" },
        });
        const unrelayed = async () =>
          (await listUnrelayedOutboxEvents(trx, { limit: 500 })).map((e) => e.id);

        expect(await unrelayed()).toContain(event.id);
        expect(await markOutboxEventsRelayed(trx, [event.id, event.id])).toBe(1n);
        expect(await markOutboxEventsRelayed(trx, [event.id])).toBe(0n);
        expect(await unrelayed()).not.toContain(event.id);

        // The bus accepting an event is not webhook fan-out.
        const unpublished = await claimUnpublishedOutboxEvents(trx, { limit: 500 });
        expect(unpublished.map((e) => e.id)).toContain(event.id);

        // Last: the guard's error aborts the transaction.
        await expect(
          trx.updateTable("events").set({ relayed_at: null }).where("id", "=", event.id).execute(),
        ).rejects.toThrow(/cannot change once set/);
      }));

    it("bounds relay batches", async () => {
      await expect(listUnrelayedOutboxEvents(db, { limit: 501 })).rejects.toThrow(RangeError);
      await expect(
        markOutboxEventsRelayed(
          db,
          Array.from({ length: 501 }, () => randomUUID()),
        ),
      ).rejects.toThrow(RangeError);
      expect(await markOutboxEventsRelayed(db, [])).toBe(0n);
    });
  });

  describe("webhooks", () => {
    const secret = () => randomBytes(48);

    it("serializes disable with in-flight fan-out and never resends it on re-enable", async () => {
      const merchant = randomUUID();
      const scope = { merchant_id: merchant };
      let releasePublisher: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        releasePublisher = resolve;
      });
      let publisher: Promise<void> | undefined;
      let disabling: ReturnType<typeof disableWebhookEndpoint> | undefined;
      try {
        const fixture = await db.transaction().execute(async (trx) => {
          await trx
            .insertInto("merchants")
            .values({
              id: merchant,
              type: "auto_entrepreneur",
              status: "approved",
              legal_name: "Synthetic concurrency merchant",
              display_name: "Synthetic shop",
              ae_number: `AE-${merchant}`,
            })
            .execute();
          const endpoint = await createWebhookEndpoint(trx, {
            ...scope,
            actor: API,
            url: "https://example.com/hook",
            event_types: ["*"],
            secret_encrypted: secret(),
          });
          const event = await appendOutboxEvent(trx, {
            ...scope,
            type: "payment.created",
            data: {},
          });
          return { endpoint, event };
        });
        let signalEnqueued: () => void = () => undefined;
        const enqueued = new Promise<void>((resolve) => {
          signalEnqueued = resolve;
        });
        publisher = db.transaction().execute(async (trx) => {
          expect(await enqueueWebhookDeliveries(trx, fixture.event.id)).toBe(1n);
          signalEnqueued();
          await held;
        });
        await Promise.race([enqueued, publisher]);
        let signalStarted: () => void = () => undefined;
        const started = new Promise<void>((resolve) => {
          signalStarted = resolve;
        });
        let disablePid = 0;
        let disableFinished = false;
        const target = { ...scope, actor: API, endpoint_id: fixture.endpoint.id };
        disabling = db.transaction().execute(async (trx) => {
          const result = await sql<{ pid: number }>`SELECT pg_backend_pid() AS pid`.execute(trx);
          disablePid = result.rows[0]?.pid ?? 0;
          signalStarted();
          return disableWebhookEndpoint(trx, target);
        });
        void disabling.then(
          () => {
            disableFinished = true;
          },
          () => {
            disableFinished = true;
          },
        );
        await Promise.race([started, disabling]);
        let blocked = false;
        const deadline = Date.now() + 2000;
        while (!disableFinished && Date.now() < deadline) {
          const result = await sql<{
            blocked: boolean;
          }>`SELECT cardinality(pg_blocking_pids(${disablePid})) > 0 AS blocked`.execute(db);
          blocked = result.rows[0]?.blocked === true;
          if (blocked) break;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        releasePublisher();
        await publisher;
        const disabled = await disabling;
        expect(blocked).toBe(true);
        expect(disabled.abandoned_deliveries).toBe(1n);
        await db.transaction().execute((trx) => enableWebhookEndpoint(trx, target));
        const claimed = await db.transaction().execute((trx) => claimDueWebhookDeliveries(trx));
        expect(claimed.some((delivery) => delivery.event.id === fixture.event.id)).toBe(false);
        const delivery = await db
          .selectFrom("webhook_deliveries")
          .select(["status", "last_error"])
          .where("event_id", "=", fixture.event.id)
          .executeTakeFirstOrThrow();
        expect(delivery).toEqual({ status: "failed", last_error: "endpoint_disabled" });
      } finally {
        releasePublisher();
        await Promise.allSettled([publisher, disabling]);
        await db.deleteFrom("webhook_endpoints").where("merchant_id", "=", merchant).execute();
        await db.deleteFrom("events").where("merchant_id", "=", merchant).execute();
        await db.deleteFrom("audit_logs").where("merchant_id", "=", merchant).execute();
        await db.deleteFrom("merchants").where("id", "=", merchant).execute();
      }
    });

    it("validates endpoints and enforces the active-endpoint limit", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const base = { ...s.scope, actor: API, secret_encrypted: secret() };
        await expect(
          createWebhookEndpoint(trx, {
            ...base,
            url: "http://example.com/hook",
            event_types: ["*"],
          }),
        ).rejects.toThrow(/HTTPS/);
        await expect(
          createWebhookEndpoint(trx, {
            ...base,
            url: "https://example.com/hook",
            event_types: ["*", "payment.created"] as never,
          }),
        ).rejects.toThrow(/on its own/);
        for (let i = 0; i < MAX_ACTIVE_WEBHOOK_ENDPOINTS; i++) {
          await createWebhookEndpoint(trx, {
            ...base,
            url: `https://example.com/${i}`,
            event_types: ["*"],
          });
        }
        await expect(
          createWebhookEndpoint(trx, { ...base, url: "https://example.com/x", event_types: ["*"] }),
        ).rejects.toMatchObject({ code: "endpoint_limit" });
      }));

    it("fans out only to matching endpoints of the same merchant", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const make = (
          types: readonly ["*"] | readonly ("payment.succeeded" | "refund.failed")[],
          scope = s.scope,
        ) =>
          createWebhookEndpoint(trx, {
            ...scope,
            actor: API,
            url: "https://example.com/hook",
            event_types: types,
            secret_encrypted: secret(),
          });
        const all = await make(["*"]);
        const payments = await make(["payment.succeeded"]);
        await make(["refund.failed"]);
        await make(["*"], { merchant_id: s.other });
        const another = await make(["*"], { merchant_id: s.merchant });
        const event = await appendOutboxEvent(trx, {
          ...s.scope,
          type: "payment.succeeded",
          data: {},
        });
        expect(await enqueueWebhookDeliveries(trx, event.id)).toBe(3n);
        expect(await enqueueWebhookDeliveries(trx, event.id)).toBe(0n);
        const deliveries = await trx
          .selectFrom("webhook_deliveries")
          .select("endpoint_id")
          .where("event_id", "=", event.id)
          .execute();
        expect(deliveries.map((d) => d.endpoint_id).sort()).toEqual(
          [all.id, payments.id, another.id].sort(),
        );
      }));

    it("leases attempts with claim tokens, retries and gives up", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const endpoint = await createWebhookEndpoint(trx, {
          ...s.scope,
          actor: API,
          url: "https://example.com/hook",
          event_types: ["*"],
          secret_encrypted: secret(),
        });
        const event = await appendOutboxEvent(trx, {
          ...s.scope,
          type: "payment.created",
          data: { a: 1 },
        });
        await enqueueWebhookDeliveries(trx, event.id);
        const mine = async () =>
          (await claimDueWebhookDeliveries(trx)).filter((c) => c.endpoint_id === endpoint.id);

        const [claim] = await mine();
        expect(claim).toMatchObject({
          attempt: 1,
          url: "https://example.com/hook",
          event: { id: event.id },
        });
        if (!claim) throw new Error("no claim");
        expect(await mine()).toEqual([]);

        const failed = await recordWebhookDeliveryFailed(trx, {
          delivery_id: claim.delivery_id,
          claim_token: claim.claim_token,
          attempt: 1,
          response_code: 500,
          response_ms: 120,
          error_code: "http_500",
        });
        expect(failed?.status).toBe("pending");
        const { rows } = await sql<{ seconds: number }>`
          SELECT round(extract(epoch FROM next_retry_at - statement_timestamp()))::int AS seconds
          FROM webhook_deliveries WHERE id = ${claim.delivery_id}`.execute(trx);
        expect(rows[0]?.seconds).toBeGreaterThanOrEqual(59);
        // The same claim cannot record a second outcome.
        expect(
          await recordWebhookDeliverySucceeded(trx, {
            delivery_id: claim.delivery_id,
            claim_token: claim.claim_token,
            attempt: 1,
            response_code: 200,
            response_ms: 10,
          }),
        ).toBeUndefined();

        await trx
          .updateTable("webhook_deliveries")
          .set({ attempt: MAX_WEBHOOK_DELIVERY_ATTEMPTS - 1, next_retry_at: new Date(0) })
          .where("id", "=", claim.delivery_id)
          .execute();
        const [last] = await mine();
        expect(last?.attempt).toBe(MAX_WEBHOOK_DELIVERY_ATTEMPTS);
        const gaveUp = await recordWebhookDeliveryFailed(trx, {
          delivery_id: claim.delivery_id,
          claim_token: last?.claim_token ?? "",
          attempt: MAX_WEBHOOK_DELIVERY_ATTEMPTS,
          response_code: null,
          response_ms: null,
          error_code: "timeout",
        });
        expect(gaveUp).toMatchObject({ status: "gave_up", next_retry_at: null });

        const retried = await retryWebhookDelivery(trx, {
          ...s.scope,
          delivery_id: claim.delivery_id,
          actor: STAFF,
        });
        expect(retried).toMatchObject({ status: "pending", attempt: 0 });
        const audit = await trx
          .selectFrom("audit_logs")
          .select("data")
          .where("action", "=", "webhook_delivery.retried")
          .where("merchant_id", "=", s.merchant)
          .executeTakeFirstOrThrow();
        expect(audit.data).toMatchObject({ delivery_id: claim.delivery_id.toString() });
        const [again] = await mine();
        const ok = await recordWebhookDeliverySucceeded(trx, {
          delivery_id: claim.delivery_id,
          claim_token: again?.claim_token ?? "",
          attempt: again?.attempt ?? 0,
          response_code: 204,
          response_ms: 30,
        });
        expect(ok?.status).toBe("succeeded");
      }));

    it("gives up deliveries whose final attempt lease expired", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const endpoint = await createWebhookEndpoint(trx, {
          ...s.scope,
          actor: API,
          url: "https://example.com/hook",
          event_types: ["*"],
          secret_encrypted: secret(),
        });
        const event = await appendOutboxEvent(trx, {
          ...s.scope,
          type: "payment.created",
          data: {},
        });
        await enqueueWebhookDeliveries(trx, event.id);
        await trx
          .updateTable("webhook_deliveries")
          .set({ attempt: MAX_WEBHOOK_DELIVERY_ATTEMPTS, next_retry_at: new Date(0) })
          .where("endpoint_id", "=", endpoint.id)
          .execute();
        await claimDueWebhookDeliveries(trx);
        const row = await trx
          .selectFrom("webhook_deliveries")
          .select(["status", "last_error"])
          .where("endpoint_id", "=", endpoint.id)
          .executeTakeFirstOrThrow();
        expect(row).toEqual({ status: "gave_up", last_error: "lease_expired" });
      }));

    it("invalidates an old worker's claim after a manual resend", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const endpoint = await createWebhookEndpoint(trx, {
          ...s.scope,
          actor: API,
          url: "https://example.com/hook",
          event_types: ["*"],
          secret_encrypted: secret(),
        });
        const target = { ...s.scope, endpoint_id: endpoint.id, actor: STAFF };
        const event = await appendOutboxEvent(trx, {
          ...s.scope,
          type: "payment.created",
          data: {},
        });
        await enqueueWebhookDeliveries(trx, event.id);
        const [oldClaim] = (await claimDueWebhookDeliveries(trx)).filter(
          (c) => c.endpoint_id === endpoint.id,
        );
        if (!oldClaim) throw new Error("no claim");
        await disableWebhookEndpoint(trx, target);
        await enableWebhookEndpoint(trx, target);
        await retryWebhookDelivery(trx, {
          ...s.scope,
          delivery_id: oldClaim.delivery_id,
          actor: STAFF,
        });
        const [newClaim] = (await claimDueWebhookDeliveries(trx)).filter(
          (c) => c.endpoint_id === endpoint.id,
        );
        expect(newClaim?.attempt).toBe(oldClaim.attempt);
        expect(
          await recordWebhookDeliveryFailed(trx, {
            delivery_id: oldClaim.delivery_id,
            claim_token: oldClaim.claim_token,
            attempt: oldClaim.attempt,
            response_code: null,
            response_ms: null,
            error_code: "timeout",
          }),
        ).toBeUndefined();
        const ok = await recordWebhookDeliverySucceeded(trx, {
          delivery_id: oldClaim.delivery_id,
          claim_token: newClaim?.claim_token ?? "",
          attempt: newClaim?.attempt ?? 0,
          response_code: 200,
          response_ms: 5,
        });
        expect(ok?.status).toBe("succeeded");
      }));

    it("abandons pending deliveries on disable and rotates secrets optimistically", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const original = secret();
        const endpoint = await createWebhookEndpoint(trx, {
          ...s.scope,
          actor: API,
          url: "https://example.com/hook",
          event_types: ["*"],
          secret_encrypted: original,
        });
        const target = { ...s.scope, endpoint_id: endpoint.id, actor: STAFF };
        await expect(
          rotateWebhookEndpointSecret(trx, {
            ...target,
            secret_encrypted: secret(),
            expected_secret_encrypted: secret(),
          }),
        ).rejects.toMatchObject({ code: "stale_secret" });
        await rotateWebhookEndpointSecret(trx, {
          ...target,
          secret_encrypted: secret(),
          expected_secret_encrypted: original,
        });

        const event = await appendOutboxEvent(trx, {
          ...s.scope,
          type: "payment.created",
          data: {},
        });
        await enqueueWebhookDeliveries(trx, event.id);
        const result = await disableWebhookEndpoint(trx, target);
        expect(result.abandoned_deliveries).toBe(1n);
        expect((await disableWebhookEndpoint(trx, target)).abandoned_deliveries).toBe(0n);
        const delivery = await trx
          .selectFrom("webhook_deliveries")
          .select(["status", "last_error"])
          .where("event_id", "=", event.id)
          .executeTakeFirstOrThrow();
        expect(delivery).toEqual({ status: "failed", last_error: "endpoint_disabled" });
      }));
  });

  describe("payment links", () => {
    it("creates, hides unavailable links publicly and guards reactivation", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const base = { ...s.scope, actor: API, currency: "MAD" as const };
        const link = await createPaymentLink(trx, {
          ...base,
          slug: `slug_${randomBytes(6).toString("hex")}`,
          title: "  Handmade bag  ",
          amount_minor: 30000n,
        });
        expect(link.title).toBe("Handmade bag");
        await expect(
          createPaymentLink(trx, { ...base, slug: link.slug, title: "Again", amount_minor: null }),
        ).rejects.toMatchObject({ code: "slug_taken" });
        await expect(
          createPaymentLink(trx, {
            ...base,
            slug: `slug_${randomBytes(6).toString("hex")}`,
            title: "Old",
            amount_minor: null,
            expires_at: new Date(Date.now() - 60_000),
          }),
        ).rejects.toMatchObject({ code: "expiry_in_past" });

        expect((await findPublicPaymentLinkBySlug(trx, link.slug))?.merchant_display_name).toBe(
          "Test Shop",
        );
        const target = { ...s.scope, payment_link_id: link.id, actor: STAFF };
        await deactivatePaymentLink(trx, target);
        expect(await findPublicPaymentLinkBySlug(trx, link.slug)).toBeUndefined();
        await trx
          .updateTable("payment_links")
          .set({ expires_at: new Date(Date.now() - 1000) })
          .where("id", "=", link.id)
          .execute();
        await expect(reactivatePaymentLink(trx, target)).rejects.toMatchObject({
          code: "link_expired",
        });
      }));

    it("refuses live links for merchants that are not approved", () =>
      inRollback(async (trx) => {
        const s = await seed(trx, "draft");
        await expect(
          createPaymentLink(trx, {
            merchant_id: s.merchant,
            actor: API,
            currency: "MAD",
            slug: `slug_${randomBytes(6).toString("hex")}`,
            title: "Live",
            amount_minor: null,
          }),
        ).rejects.toMatchObject({ code: "merchant_not_eligible" });
      }));
  });

  describe("checkout sessions", () => {
    async function payableSession(trx: Transaction<Database>) {
      const s = await seed(trx);
      await trx
        .insertInto("merchant_verifications")
        .values({
          merchant_id: s.merchant,
          payment_provider_id: s.paymentProviderId,
          method: "provider_kyc",
          provider_reference: `synthetic-${randomUUID()}`,
          status: "verified",
          level: "level_1",
        })
        .execute();
      await provisionWallet(trx, {
        merchant_id: s.merchant,
        payment_provider_id: s.paymentProviderId,
        currency: "MAD",
      });
      await provisionPaymentProviderReceivableAccount(trx, {
        payment_provider_id: s.paymentProviderId,
        currency: "MAD",
        actor: API,
      });
      const tokenHash = await digest(trx, randomUUID());
      const created = await session(trx, s, {
        amount_minor: 1000n,
        public_token_hash: tokenHash,
        line_items: [{ name: "Synthetic item", quantity: 1, unit_amount_minor: 1000n }],
      });
      return {
        ...s,
        created,
        input: {
          ...s.scope,
          checkout_session_id: created.id,
          public_token_hash: tokenHash,
          actor: API,
          idempotency_key: `checkout:${created.id}`,
        },
      };
    }

    it("prepares one pinned payment and preserves the first encrypted redirect across retries", () =>
      inRollback(async (trx) => {
        const s = await payableSession(trx);
        const first = await prepareCheckoutPayment(trx, {
          ...s.input,
          customer: { email: "synthetic@example.invalid" },
        });
        expect(first).toMatchObject({
          claimed: true,
          payment: { wallet_id: s.wallet, status: "pending", amount_minor: 1000n },
          redirect_encrypted: null,
        });
        await sql`SET CONSTRAINTS ALL IMMEDIATE`.execute(trx);
        expect(
          await recordCheckoutPaymentRedirect(trx, {
            ...s.input,
            payment_id: first.payment.id,
            redirect_encrypted: "synthetic-encrypted-redirect",
          }),
        ).toBe("synthetic-encrypted-redirect");
        expect(
          await recordCheckoutPaymentRedirect(trx, {
            ...s.input,
            payment_id: first.payment.id,
            redirect_encrypted: "another-encrypted-value",
          }),
        ).toBe("synthetic-encrypted-redirect");
        const retry = await prepareCheckoutPayment(trx, {
          ...s.input,
          idempotency_key: "another-key",
        });
        expect(retry).toMatchObject({
          claimed: false,
          payment: { id: first.payment.id },
          redirect_encrypted: "synthetic-encrypted-redirect",
        });
        const routed = await findCheckoutSessionByTokenHash(trx, s.input.public_token_hash);
        expect(routed).toMatchObject({ wallet_id: s.wallet, payment_id: first.payment.id });
        expect(routed).not.toHaveProperty("payment_redirect_encrypted");
        expect(routed).not.toHaveProperty("customer_email");
        const payments = await trx
          .selectFrom("payments")
          .select("id")
          .where("merchant_id", "=", s.merchant)
          .execute();
        expect(payments).toHaveLength(1);
        await expect(
          prepareCheckoutPayment(trx, {
            ...s.input,
            customer: { email: "different@example.invalid" },
          }),
        ).rejects.toMatchObject({ code: "customer_conflict" });
        await expect(expireCheckoutSession(trx, s.input)).rejects.toMatchObject({
          code: "payment_in_progress",
        });
      }));

    it("enforces scoped token access, expiry and legacy wallet binding", () =>
      inRollback(async (trx) => {
        const s = await payableSession(trx);
        await expect(
          lockCheckoutSessionForPayment(trx, { ...s.input, merchant_id: s.other }),
        ).rejects.toMatchObject({ code: "session_not_found" });
        expect(await lockCheckoutSessionForPayment(trx, { ...s.input })).toMatchObject({
          id: s.created.id,
        });
        await expect(
          lockCheckoutSessionForPayment(trx, { ...s.input, public_token_hash: "f".repeat(64) }),
        ).rejects.toMatchObject({ code: "session_not_found" });
        await trx
          .updateTable("checkout_sessions")
          .set({ expires_at: new Date("2000-01-01") })
          .where("id", "=", s.created.id)
          .execute();
        await expect(lockCheckoutSessionForPayment(trx, s.input)).rejects.toMatchObject({
          code: "session_expired",
        });
        const legacy = await trx
          .insertInto("checkout_sessions")
          .values({
            merchant_id: s.merchant,
            amount_minor: 1000n,
            public_token: "e".repeat(64),
            subtotal_minor: 1000n,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        await expect(
          lockCheckoutSessionForPayment(trx, {
            ...s.input,
            checkout_session_id: legacy.id,
            public_token_hash: "e".repeat(64),
          }),
        ).rejects.toMatchObject({ code: "wallet_binding_missing" });
      }));

    it("expires once, records one audit and rejects further payment preparation", () =>
      inRollback(async (trx) => {
        const s = await payableSession(trx);
        expect(await expireCheckoutSession(trx, s.input)).toMatchObject({
          changed: true,
          session: { status: "expired" },
        });
        expect(await expireCheckoutSession(trx, s.input)).toMatchObject({
          changed: false,
          session: { status: "expired" },
        });
        const logs = await trx
          .selectFrom("audit_logs")
          .select("id")
          .where("merchant_id", "=", s.merchant)
          .where("action", "=", "checkout_session.expired")
          .execute();
        expect(logs).toHaveLength(1);
        await expect(prepareCheckoutPayment(trx, s.input)).rejects.toMatchObject({
          code: "session_not_open",
        });
      }));

    it("enforces redirect immutability in PostgreSQL and still records a real response after suspension", () =>
      inRollback(async (trx) => {
        const s = await payableSession(trx);
        const first = await prepareCheckoutPayment(trx, s.input);
        await trx
          .updateTable("merchants")
          .set({ status: "suspended" })
          .where("id", "=", s.merchant)
          .execute();
        await recordCheckoutPaymentRedirect(trx, {
          ...s.input,
          payment_id: first.payment.id,
          redirect_encrypted: "synthetic-ciphertext",
        });
        await sql`SAVEPOINT redirect_guard`.execute(trx);
        await expect(
          trx
            .updateTable("checkout_sessions")
            .set({ payment_redirect_encrypted: "tampered" })
            .where("id", "=", s.created.id)
            .execute(),
        ).rejects.toMatchObject({ code: "23514" });
        await sql`ROLLBACK TO SAVEPOINT redirect_guard`.execute(trx);
        expect(
          await findCheckoutSessionByTokenHash(trx, s.input.public_token_hash),
        ).toBeUndefined();
      }));

    async function session(
      trx: Transaction<Database>,
      s: Awaited<ReturnType<typeof seed>>,
      extra = {},
    ) {
      return createCheckoutSession(trx, {
        ...s.scope,
        wallet_id: s.wallet,
        actor: API,
        public_token_hash: await digest(trx, randomUUID()),
        amount_minor: 25000n,
        currency: "MAD",
        line_items: [{ name: "DET Level 3 — 1 month", quantity: 1, unit_amount_minor: 25000n }],
        metadata: { order: "A-1" },
        ...extra,
      });
    }

    it("validates totals and payment-link amounts", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        await expect(
          session(trx, s, { line_items: [{ name: "x", quantity: 2, unit_amount_minor: 100n }] }),
        ).rejects.toThrow(/line items/);
        const link = await createPaymentLink(trx, {
          ...s.scope,
          actor: API,
          currency: "MAD",
          slug: `slug_${randomBytes(6).toString("hex")}`,
          title: "Fixed",
          amount_minor: 10000n,
        });
        await expect(session(trx, s, { payment_link_id: link.id })).rejects.toMatchObject({
          code: "payment_link_not_eligible",
        });
      }));

    it("attaches a matching payment, refuses a mismatched one, completes once", async (context) =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const created = await session(trx, s);
        expect(created.line_items).toHaveLength(1);
        const target = { ...s.scope, checkout_session_id: created.id };

        const wrongAmount = await s.payment(1000n);
        await expect(
          attachCheckoutPayment(trx, { ...target, payment_id: wrongAmount }),
        ).rejects.toMatchObject({
          code: "payment_mismatch",
        });
        const paymentId = await s.payment(25000n);
        const attached = await attachCheckoutPayment(trx, { ...target, payment_id: paymentId });
        expect(attached).toMatchObject({
          changed: true,
          session: { status: "redirected", payment_id: paymentId },
        });
        expect(
          (await attachCheckoutPayment(trx, { ...target, payment_id: paymentId })).changed,
        ).toBe(false);
        await expect(
          attachCheckoutPayment(trx, { ...target, payment_id: await s.payment() }),
        ).rejects.toMatchObject({
          code: "payment_in_progress",
        });
        await expect(cancelCheckoutSession(trx, { ...target, actor: STAFF })).rejects.toMatchObject(
          {
            code: "payment_in_progress",
          },
        );
        await expect(completeCheckoutSession(trx, target)).rejects.toMatchObject({
          code: "payment_not_succeeded",
        });

        if (!(await forcePaymentStatus(trx, paymentId, "succeeded"))) return context.skip();
        expect((await completeCheckoutSession(trx, target)).changed).toBe(true);
        const replay = await completeCheckoutSession(trx, target);
        expect(replay).toMatchObject({ changed: false, session: { status: "complete" } });
      }));

    it("exposes a public view without metadata and expires stale sessions", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const token = randomUUID();
        const created = await session(trx, s, { public_token_hash: await digest(trx, token) });
        const view = await findPublicCheckoutSessionByTokenHash(trx, await digest(trx, token));
        expect(view).toMatchObject({ id: created.id, merchant_display_name: "Test Shop" });
        expect(view).not.toHaveProperty("metadata");
        expect(view?.line_items[0]).not.toHaveProperty("checkout_session_id");

        await trx
          .updateTable("checkout_sessions")
          .set({ expires_at: new Date(Date.now() - 1000) })
          .where("id", "=", created.id)
          .execute();
        const expired = await expireCheckoutSessions(trx, { limit: 500 });
        expect(expired.find((e) => e.id === created.id)?.status).toBe("expired");
      }));
    it("never attaches one payment to two sessions", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const a = await session(trx, s);
        const b = await session(trx, s);
        const paymentId = await s.payment(25000n);
        await attachCheckoutPayment(trx, {
          ...s.scope,
          checkout_session_id: a.id,
          payment_id: paymentId,
        });
        await expect(
          attachCheckoutPayment(trx, {
            ...s.scope,
            checkout_session_id: b.id,
            payment_id: paymentId,
          }),
        ).rejects.toMatchObject({ code: "payment_already_attached" });
      }));

    it("hides customer contact data once the session can no longer be paid", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const token = randomUUID();
        const created = await session(trx, s, {
          public_token_hash: await digest(trx, token),
          customer: { email: "salma@example.com", name: "Salma" },
        });
        const open = await findPublicCheckoutSessionByTokenHash(trx, await digest(trx, token));
        expect(open).toMatchObject({ customer_email: "salma@example.com", customer_name: "Salma" });
        await cancelCheckoutSession(trx, {
          ...s.scope,
          checkout_session_id: created.id,
          actor: STAFF,
        });
        const closed = await findPublicCheckoutSessionByTokenHash(trx, await digest(trx, token));
        expect(closed).toMatchObject({
          status: "canceled",
          customer_email: null,
          customer_name: null,
        });
        await trx
          .updateTable("merchants")
          .set({ status: "suspended" })
          .where("id", "=", s.merchant)
          .execute();
        expect(
          await findPublicCheckoutSessionByTokenHash(trx, await digest(trx, token)),
        ).toBeUndefined();
      }));
  });

  describe("HTTP idempotency", () => {
    const base = (s: Awaited<ReturnType<typeof seed>>, key: string, path = "/v1/payments") => ({
      ...s.scope,
      idempotency_key: key,
      request_method: "POST" as const,
      request_path: path,
      request_hash: "b".repeat(64),
    });
    const tokenOf = (result: Awaited<ReturnType<typeof beginIdempotentRequest>>) =>
      result.state === "started" ? result.lock_token : "";

    it("starts, blocks, replays, detects mismatch and isolates merchants", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const request = base(s, "key-1");
        const started = await beginIdempotentRequest(trx, request);
        expect(started).toMatchObject({ state: "started", recovered: false });
        expect(await beginIdempotentRequest(trx, request)).toEqual({ state: "in_progress" });
        expect(
          await completeIdempotentRequest(trx, {
            ...request,
            lock_token: tokenOf(started),
            response_code: 201,
            response_body: { id: "pay_1" },
          }),
        ).toBe(true);
        expect(await beginIdempotentRequest(trx, request)).toEqual({
          state: "replay",
          response_code: 201,
          response_body: { id: "pay_1" },
        });
        expect(
          await beginIdempotentRequest(trx, { ...request, request_hash: "c".repeat(64) }),
        ).toEqual({ state: "mismatch" });
        const otherRequest = { ...request, merchant_id: s.other };
        const other = await beginIdempotentRequest(trx, otherRequest);
        expect(other).toMatchObject({ state: "started", recovered: false });
        expect(await findIdempotencyRecord(trx, request)).toMatchObject({
          idempotency_key: "key-1",
          response_code: 201,
        });
        for (const code of [503, 409, 429]) {
          await expect(
            completeIdempotentRequest(trx, {
              ...otherRequest,
              lock_token: tokenOf(other),
              response_code: code,
              response_body: null,
            }),
          ).rejects.toThrow(/replayable/);
        }
      }));

    it("lets only the current holder release or complete after a takeover", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const request = base(s, "key-2", "/v1/refunds");
        const first = await beginIdempotentRequest(trx, request);
        await trx
          .updateTable("idempotency_keys")
          .set({ locked_at: new Date(Date.now() - 120_000) })
          .where("merchant_id", "=", s.merchant)
          .execute();
        const second = await beginIdempotentRequest(trx, request);
        expect(second).toMatchObject({ state: "started", recovered: true });
        expect(
          await releaseIdempotentRequest(trx, { ...request, lock_token: tokenOf(first) }),
        ).toBe(false);
        expect(
          await completeIdempotentRequest(trx, {
            ...request,
            lock_token: tokenOf(first),
            response_code: 200,
            response_body: null,
          }),
        ).toBe(false);
        expect(await beginIdempotentRequest(trx, request)).toEqual({ state: "in_progress" });
        expect(
          await completeIdempotentRequest(trx, {
            ...request,
            lock_token: tokenOf(second),
            response_code: 200,
            response_body: [1, 2],
          }),
        ).toBe(true);
      }));

    it("releases, refuses to recycle a held key and prunes expired keys", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const request = base(s, "key-3");
        const started = await beginIdempotentRequest(trx, request);
        expect(
          await releaseIdempotentRequest(trx, { ...request, lock_token: tokenOf(started) }),
        ).toBe(true);
        const again = await beginIdempotentRequest(trx, request);
        expect(again.state).toBe("started");

        // Old created_at but a fresh lock: still in flight, never recycled.
        await trx
          .updateTable("idempotency_keys")
          .set({ created_at: new Date(Date.now() - 2 * 86_400_000) })
          .where("merchant_id", "=", s.merchant)
          .execute();
        expect(await beginIdempotentRequest(trx, request)).toEqual({ state: "in_progress" });

        await completeIdempotentRequest(trx, {
          ...request,
          lock_token: tokenOf(again),
          response_code: 200,
          response_body: null,
        });
        expect(
          await beginIdempotentRequest(trx, { ...request, request_hash: "e".repeat(64) }),
        ).toMatchObject({ state: "started", recovered: false });
        await trx
          .updateTable("idempotency_keys")
          .set({
            created_at: new Date(Date.now() - 2 * 86_400_000),
            locked_at: new Date(Date.now() - 2 * 86_400_000),
          })
          .where("merchant_id", "=", s.merchant)
          .execute();
        expect(await pruneIdempotencyKeys(trx, { limit: 5000 })).toBeGreaterThanOrEqual(1n);
        expect(await findIdempotencyRecord(trx, request)).toBeUndefined();
      }));
  });

  describe("monitoring alerts", () => {
    const worker = { kind: "worker", name: "reconcile-payment-provider" } as const;

    it("deduplicates per rule and subject and checks merchant ownership", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const paymentId = await s.payment();
        const raise = (extra = {}) =>
          raiseMonitoringAlert(trx, {
            merchant_id: s.merchant,
            rule_code: "RAPID_IN_OUT",
            severity: 4,
            details: { window_minutes: 60, amount_minor: "500000" },
            actor: worker,
            wallet_id: s.wallet,
            ...extra,
          });
        expect((await raise()).created).toBe(true);
        expect((await raise()).created).toBe(false);
        expect((await raise({ payment_id: paymentId })).created).toBe(true);
        await expect(raise({ wallet_id: s.otherWallet })).rejects.toMatchObject({
          code: "reference_mismatch",
        });
        await expect(raise({ merchant_id: s.other })).rejects.toMatchObject({
          code: "reference_mismatch",
        });
        await expect(raise({ rule_code: "rapid" })).rejects.toThrow(RangeError);
      }));

    it("enforces the review workflow and never tips off the merchant", () =>
      inRollback(async (trx) => {
        const s = await seed(trx);
        const { alert } = await raiseMonitoringAlert(trx, {
          merchant_id: s.merchant,
          rule_code: "TIER_LIMIT_NEAR",
          severity: 5,
          details: {},
          actor: API,
        });
        type Status = "open" | "reviewing" | "escalated" | "dismissed";
        const change = (
          expected: Status,
          status: Status,
          actor: typeof STAFF | { kind: "api_key"; id: string } = STAFF,
        ) =>
          changeMonitoringAlertStatus(trx, {
            alert_id: alert.id,
            expected_status: expected,
            status,
            actor,
          });
        await expect(
          change("open", "reviewing", { kind: "api_key", id: randomUUID() }),
        ).rejects.toMatchObject({ code: "actor_not_allowed" });
        const reviewing = await change("open", "reviewing");
        expect(reviewing).toMatchObject({ status: "reviewing", reviewed_by: `user:${STAFF.id}` });
        await expect(change("open", "escalated")).rejects.toMatchObject({ code: "stale_status" });
        await change("reviewing", "escalated");
        await expect(change("escalated", "open")).rejects.toMatchObject({
          code: "invalid_transition",
        });
        await change("escalated", "dismissed");
        await expect(change("dismissed", "open")).rejects.toMatchObject({
          code: "invalid_transition",
        });

        const merchantAudit = await listMerchantAuditLogs(trx, {
          merchant_id: s.merchant,
          limit: 100,
        });
        expect(merchantAudit.items.filter((a) => a.action.startsWith("monitoring_alert."))).toEqual(
          [],
        );
        const internal = await trx
          .selectFrom("audit_logs")
          .select("action")
          .where("target", "=", `monitoring_alert:${alert.id}`)
          .execute();
        expect(internal).toHaveLength(4);

        const queue = await listMonitoringAlertQueue(trx, {
          statuses: ["dismissed"],
          min_severity: 5,
          limit: 100,
        });
        expect(queue.items.map((a) => a.id)).toContain(alert.id);
      }));

    it("raises a new alert when the open one is dismissed concurrently", async () => {
      const merchant = randomUUID();
      await db
        .insertInto("merchants")
        .values({
          id: merchant,
          type: "auto_entrepreneur",
          status: "approved",
          legal_name: "Concurrency",
          display_name: "Concurrency",
          ae_number: "AE-ALERT",
        })
        .execute();
      const raiseInput = {
        merchant_id: merchant,
        rule_code: "MANY_SMALL_DEPOSITS",
        severity: 3,
        details: {},
        actor: worker,
      };
      try {
        const first = await db
          .transaction()
          .execute((trx) => raiseMonitoringAlert(trx, raiseInput));
        let releaseReviewer: () => void = () => undefined;
        const reviewerHolds = new Promise<void>((resolve) => {
          releaseReviewer = resolve;
        });
        const reviewer = db.transaction().execute(async (trx) => {
          await changeMonitoringAlertStatus(trx, {
            alert_id: first.alert.id,
            expected_status: "open",
            status: "dismissed",
            actor: STAFF,
          });
          await reviewerHolds;
        });
        await new Promise((resolve) => setTimeout(resolve, 100));
        const raising = db.transaction().execute((trx) => raiseMonitoringAlert(trx, raiseInput));
        await new Promise((resolve) => setTimeout(resolve, 100));
        releaseReviewer();
        await reviewer;
        const second = await raising;
        expect(second.created).toBe(true);
        expect(second.alert.id).not.toBe(first.alert.id);
      } finally {
        const ids = (
          await db
            .selectFrom("monitoring_alerts")
            .select("id")
            .where("merchant_id", "=", merchant)
            .execute()
        ).map((a) => `monitoring_alert:${a.id}`);
        if (ids.length > 0) await db.deleteFrom("audit_logs").where("target", "in", ids).execute();
        await db.deleteFrom("monitoring_alerts").where("merchant_id", "=", merchant).execute();
        await db.deleteFrom("merchants").where("id", "=", merchant).execute();
      }
    });
  });
});
