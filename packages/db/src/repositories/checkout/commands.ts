import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import type { JsonObject } from "../../generated/db.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import {
  normalizeLedgerActor,
  normalizeLedgerScope,
  normalizeLedgerUuid,
} from "../ledger/validation.js";
import { lockMerchantById } from "../merchants/queries.js";
import { batchLimit, merchantMayOperate } from "../shared/validation.js";
import { lockWalletById } from "../wallets/queries.js";
import { checkoutSessionColumns } from "./columns.js";
import { CheckoutSessionError } from "./errors.js";
import { lockCheckoutInvoice, resolveCheckoutCreation } from "./invoices.js";
import { findCheckoutSessionById } from "./queries.js";
import { calculateCheckoutQuote } from "./taxes.js";
import type {
  AttachCheckoutPaymentInput,
  CancelCheckoutSessionInput,
  CheckoutSession,
  CheckoutSessionDetail,
  CheckoutSessionTarget,
  CheckoutTransitionResult,
  CreateCheckoutSessionInput,
  ExpireCheckoutSessionInput,
  ExpireCheckoutSessionsInput,
} from "./types.js";
import { assertCreateCheckoutInput, MAX_CHECKOUT_LIFETIME_SECONDS } from "./validation.js";

const now = sql<Date>`statement_timestamp()`;
/** A payment in these states can never complete the session. */
const deadPaymentStatuses = ["failed", "canceled"] as const;

function target(input: CheckoutSessionTarget) {
  return {
    ...normalizeLedgerScope(input),
    checkout_session_id: normalizeLedgerUuid(input.checkout_session_id),
  };
}

async function lockSession(trx: Transaction<Database>, where: ReturnType<typeof target>) {
  await lockCheckoutInvoice(trx, where);
  return trx
    .selectFrom("checkout_sessions")
    .select(checkoutSessionColumns)
    .select(sql<boolean>`checkout_sessions.expires_at <= statement_timestamp()`.as("is_expired"))
    .where("id", "=", where.checkout_session_id)
    .where("merchant_id", "=", where.merchant_id)
    .where("mode", "=", where.mode)
    .forUpdate()
    .executeTakeFirst();
}

function paymentStatus(trx: Transaction<Database>, paymentId: string) {
  return trx
    .selectFrom("payments")
    .select([
      "id",
      "merchant_id",
      "wallet_id",
      "customer_id",
      "mode",
      "amount_minor",
      "currency",
      "payment_link_id",
      "invoice_id",
      "status",
    ])
    .where("id", "=", paymentId)
    .forShare()
    .executeTakeFirst();
}

export async function createCheckoutSession(
  trx: Transaction<Database>,
  request: CreateCheckoutSessionInput,
): Promise<CheckoutSessionDetail> {
  const scope = normalizeLedgerScope(request);
  const merchant = await lockMerchantById(trx, scope.merchant_id);
  if (!merchant) throw new CheckoutSessionError("merchant_not_found");
  if (!merchantMayOperate(merchant, scope.mode))
    throw new CheckoutSessionError("merchant_not_eligible");

  const input = await resolveCheckoutCreation(trx, request);
  const walletId = normalizeLedgerUuid(input.wallet_id);
  const customerId =
    input.customer_id === undefined ? null : normalizeLedgerUuid(input.customer_id);
  assertCreateCheckoutInput(input);
  const actor = normalizeLedgerActor(input.actor);
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);
  const paymentLinkId =
    input.payment_link_id === undefined ? null : normalizeLedgerUuid(input.payment_link_id);

  if (customerId !== null) {
    const customer = await trx
      .selectFrom("customers")
      .select("id")
      .where("id", "=", customerId)
      .where("merchant_id", "=", scope.merchant_id)
      .where("mode", "=", scope.mode)
      .where("anonymized_at", "is", null)
      .forShare()
      .executeTakeFirst();

    if (!customer) {
      throw new CheckoutSessionError("customer_not_eligible");
    }
  }

  const wallet = await lockWalletById(trx, {
    ...scope,
    wallet_id: walletId,
    currency: input.currency,
  });

  if (wallet?.status !== "active" || wallet.payment_provider_id === null) {
    throw new CheckoutSessionError("wallet_not_eligible");
  }

  let taxInput = input;
  if (paymentLinkId !== null) {
    const link = await trx
      .selectFrom("payment_links")
      .select(["id", "amount_minor", "tax_calculation", "default_tax_rate_id"])
      .where("id", "=", paymentLinkId)
      .where("merchant_id", "=", scope.merchant_id)
      .where("mode", "=", scope.mode)
      .where("currency", "=", input.currency)
      .where("active", "=", true)
      .where((eb) => eb.or([eb("expires_at", "is", null), eb("expires_at", ">", now)]))
      .forShare()
      .executeTakeFirst();
    const lineSubtotal =
      input.line_items?.reduce(
        (sum, item) => sum + item.unit_amount_minor * BigInt(item.quantity),
        0n,
      ) ?? input.amount_minor;
    if (
      !link ||
      (link.amount_minor !== null && link.amount_minor !== lineSubtotal) ||
      input.line_items?.some((item) => item.tax_rate_id !== undefined)
    ) {
      throw new CheckoutSessionError("payment_link_not_eligible");
    }
    const { default_tax_rate_id: _default, ...base } = input;
    taxInput = {
      ...base,
      tax_calculation: link.tax_calculation === "rates" ? "rates" : "manual",
      ...(link.tax_calculation === "rates"
        ? { default_tax_rate_id: link.default_tax_rate_id }
        : {}),
    };
  }
  const quote = await calculateCheckoutQuote(trx, taxInput);
  if (quote.fields.amount_minor !== input.amount_minor)
    throw new CheckoutSessionError("quote_amount_mismatch");

  const branding: JsonObject = {};
  if (input.branding?.color !== undefined) branding.color = input.branding.color;
  if (input.branding?.logo_url !== undefined) branding.logo_url = input.branding.logo_url;
  const lifetime = input.expires_in_seconds ?? MAX_CHECKOUT_LIFETIME_SECONDS;

  const session = await trx
    .insertInto("checkout_sessions")
    .values({
      merchant_id: scope.merchant_id,
      wallet_id: wallet.id,
      mode: scope.mode,
      status: "open",
      payment_link_id: paymentLinkId,
      invoice_id: input.invoice_id,
      customer_id: customerId,
      public_token: input.public_token_hash,
      ...quote.fields,
      currency: input.currency,
      locale: input.locale ?? "fr",
      customer_email: input.customer?.email ?? null,
      customer_phone: input.customer?.phone ?? null,
      customer_name: input.customer?.name ?? null,
      success_url: input.success_url ?? null,
      cancel_url: input.cancel_url ?? null,
      branding,
      metadata: { ...(input.metadata ?? {}) },
      expires_at: sql<Date>`statement_timestamp() + ${lifetime} * interval '1 second'`,
      created_at: now,
    })
    .onConflict((conflict) => conflict.column("public_token").doNothing())
    .returning("id")
    .executeTakeFirst();
  if (!session) throw new CheckoutSessionError("token_conflict");

  for (const item of quote.items) {
    const line = await trx
      .insertInto("checkout_line_items")
      .values({
        checkout_session_id: session.id,
        merchant_id: scope.merchant_id,
        mode: scope.mode,
        currency: input.currency,
        name: item.name,
        quantity: item.quantity,
        unit_amount_minor: item.unit_amount_minor,
        image_url: item.image_url ?? null,
        tax_rate_override: item.tax_rate_override,
        tax_rate_id: item.tax_rate_id,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    if (item.tax)
      await trx
        .insertInto("checkout_line_item_taxes")
        .values({
          checkout_line_item_id: line.id,
          checkout_session_id: session.id,
          ...scope,
          currency: input.currency,
          ...item.tax,
        })
        .execute();
  }

  await appendAuditLog(trx, {
    merchant_id: scope.merchant_id,
    actor,
    action: "checkout_session.created",
    target: { kind: "checkout_session", id: session.id },
    metadata: { mode: scope.mode, ...(requestId === undefined ? {} : { request_id: requestId }) },
  });
  const detail = await findCheckoutSessionById(trx, { ...scope, checkout_session_id: session.id });
  if (!detail) throw new CheckoutSessionError("session_not_found");
  return detail;
}

export async function attachCheckoutPayment(
  trx: Transaction<Database>,
  input: AttachCheckoutPaymentInput,
): Promise<CheckoutTransitionResult> {
  const where = target(input);
  const paymentId = normalizeLedgerUuid(input.payment_id);
  if (!(await lockMerchantById(trx, where.merchant_id)))
    throw new CheckoutSessionError("session_not_found");
  const locked = await lockSession(trx, where);
  if (!locked) throw new CheckoutSessionError("session_not_found");
  const { is_expired, ...session } = locked;

  if (session.wallet_id === null) {
    throw new CheckoutSessionError("wallet_binding_missing");
  }

  if (session.status === "redirected" && session.payment_id === paymentId) {
    const payment = await paymentStatus(trx, paymentId);

    if (
      !payment ||
      payment.customer_id !== session.customer_id ||
      payment.invoice_id !== session.invoice_id
    ) {
      throw new CheckoutSessionError("payment_mismatch");
    }

    return { session, changed: false };
  }
  if (session.status !== "open" && session.status !== "redirected") {
    throw new CheckoutSessionError("session_not_open");
  }
  if (is_expired) throw new CheckoutSessionError("session_expired");
  if (session.payment_id !== null) {
    const previous = await paymentStatus(trx, session.payment_id);
    if (!previous || !deadPaymentStatuses.some((status) => status === previous.status)) {
      throw new CheckoutSessionError("payment_in_progress");
    }
  }

  const payment = await paymentStatus(trx, paymentId);
  if (
    !payment ||
    payment.merchant_id !== session.merchant_id ||
    payment.wallet_id !== session.wallet_id ||
    payment.mode !== session.mode ||
    payment.amount_minor !== session.amount_minor ||
    payment.currency !== session.currency ||
    payment.payment_link_id !== session.payment_link_id ||
    payment.invoice_id !== session.invoice_id ||
    payment.customer_id !== session.customer_id ||
    (payment.status !== "created" && payment.status !== "pending")
  ) {
    throw new CheckoutSessionError("payment_mismatch");
  }

  const elsewhere = await trx
    .selectFrom("checkout_sessions")
    .select("id")
    .where("payment_id", "=", paymentId)
    .where("id", "!=", session.id)
    .executeTakeFirst();
  if (elsewhere) throw new CheckoutSessionError("payment_already_attached");

  try {
    const updated = await trx
      .updateTable("checkout_sessions")
      .set({ status: "redirected", payment_id: paymentId, payment_redirect_encrypted: null })
      .where("id", "=", session.id)
      .returning(checkoutSessionColumns)
      .executeTakeFirstOrThrow();
    return { session: updated, changed: true };
  } catch (error) {
    if ((error as { constraint?: string }).constraint === "checkout_sessions_payment_key") {
      throw new CheckoutSessionError("payment_already_attached");
    }
    throw error;
  }
}

export async function completeCheckoutSession(
  trx: Transaction<Database>,
  input: CheckoutSessionTarget,
): Promise<CheckoutTransitionResult> {
  const where = target(input);
  if (!(await lockMerchantById(trx, where.merchant_id)))
    throw new CheckoutSessionError("session_not_found");
  const locked = await lockSession(trx, where);
  if (!locked) throw new CheckoutSessionError("session_not_found");
  const { is_expired: _expired, ...session } = locked;
  if (session.status === "complete") return { session, changed: false };
  // A real payment can succeed after the page expired; the money is real, so
  // an expired session still completes when its own payment succeeded.
  if (session.status === "canceled" || session.payment_id === null) {
    throw new CheckoutSessionError("payment_not_succeeded");
  }
  const payment = await paymentStatus(trx, session.payment_id);
  if (!payment || !["succeeded", "partially_refunded", "refunded"].includes(payment.status)) {
    throw new CheckoutSessionError("payment_not_succeeded");
  }
  const updated = await trx
    .updateTable("checkout_sessions")
    .set({ status: "complete", completed_at: now })
    .where("id", "=", session.id)
    .returning(checkoutSessionColumns)
    .executeTakeFirstOrThrow();
  return { session: updated, changed: true };
}

// Merchant API. Refused while a payment may still succeed, so a customer is
// never charged for a session the merchant believes was canceled.
export async function cancelCheckoutSession(
  trx: Transaction<Database>,
  input: CancelCheckoutSessionInput,
): Promise<CheckoutTransitionResult> {
  const where = target(input);
  const actor = normalizeLedgerActor(input.actor);
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);
  if (!(await lockMerchantById(trx, where.merchant_id)))
    throw new CheckoutSessionError("session_not_found");
  const locked = await lockSession(trx, where);
  if (!locked) throw new CheckoutSessionError("session_not_found");
  const { is_expired: _expired, ...session } = locked;
  if (session.status === "canceled") return { session, changed: false };
  if (session.status !== "open" && session.status !== "redirected") {
    throw new CheckoutSessionError("session_not_open");
  }
  if (session.payment_id !== null) {
    const payment = await paymentStatus(trx, session.payment_id);
    if (!payment || !deadPaymentStatuses.some((status) => status === payment.status)) {
      throw new CheckoutSessionError("payment_in_progress");
    }
  }
  const updated = await trx
    .updateTable("checkout_sessions")
    .set({ status: "canceled" })
    .where("id", "=", session.id)
    .returning(checkoutSessionColumns)
    .executeTakeFirstOrThrow();
  await appendAuditLog(trx, {
    merchant_id: where.merchant_id,
    actor,
    action: "checkout_session.canceled",
    target: { kind: "checkout_session", id: updated.id },
    metadata: { mode: where.mode, ...(requestId === undefined ? {} : { request_id: requestId }) },
  });
  return { session: updated, changed: true };
}

export async function expireCheckoutSession(
  trx: Transaction<Database>,
  input: ExpireCheckoutSessionInput,
): Promise<CheckoutTransitionResult> {
  const where = target(input);
  const actor = normalizeLedgerActor(input.actor);

  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);

  if (!(await lockMerchantById(trx, where.merchant_id))) {
    throw new CheckoutSessionError("session_not_found");
  }

  const locked = await lockSession(trx, where);

  if (!locked) {
    throw new CheckoutSessionError("session_not_found");
  }

  const { is_expired: _expired, ...session } = locked;

  if (session.status === "expired") {
    return { session, changed: false };
  }

  if (session.status !== "open" && session.status !== "redirected") {
    throw new CheckoutSessionError("session_not_open");
  }

  if (session.payment_id !== null) {
    const payment = await paymentStatus(trx, session.payment_id);

    if (!payment || !deadPaymentStatuses.some((status) => status === payment.status)) {
      throw new CheckoutSessionError("payment_in_progress");
    }
  }

  const updated = await trx
    .updateTable("checkout_sessions")
    .set({
      status: "expired",
      expires_at: sql<Date>`
        LEAST(expires_at, statement_timestamp())
      `,
    })
    .where("id", "=", session.id)
    .returning(checkoutSessionColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: where.merchant_id,
    actor,
    action: "checkout_session.expired",
    target: {
      kind: "checkout_session",
      id: updated.id,
    },
    metadata: {
      mode: where.mode,
      ...(requestId === undefined ? {} : { request_id: requestId }),
    },
  });

  return { session: updated, changed: true };
}

export async function expireCheckoutSessions(
  trx: Transaction<Database>,
  input: ExpireCheckoutSessionsInput = {},
): Promise<CheckoutSession[]> {
  const limit = batchLimit(input.limit, "Checkout expiry", 500);
  const dueQuery = trx
    .selectFrom("checkout_sessions")
    .leftJoin("payments", "payments.id", "checkout_sessions.payment_id")
    .where("checkout_sessions.expires_at", "<=", now)
    .where((eb) =>
      eb.or([
        eb("checkout_sessions.status", "=", "open"),
        eb.and([
          eb("checkout_sessions.status", "=", "redirected"),
          eb.or([
            eb("checkout_sessions.payment_id", "is", null),
            eb("payments.status", "in", [...deadPaymentStatuses]),
          ]),
        ]),
      ]),
    );

  const merchants = await trx
    .selectFrom("merchants")
    .select("id")
    .where((eb) =>
      eb.exists(
        dueQuery
          .select("checkout_sessions.id")
          .where("checkout_sessions.merchant_id", "=", sql.ref<string>("merchants.id")),
      ),
    )
    .orderBy("id", "asc")
    .limit(limit)
    .forUpdate()
    .skipLocked()
    .execute();

  if (merchants.length === 0) return [];

  const due = await dueQuery
    .select("checkout_sessions.id")
    .where(
      "checkout_sessions.merchant_id",
      "in",
      merchants.map((merchant) => merchant.id),
    )
    .orderBy("checkout_sessions.expires_at", "asc")
    .orderBy("checkout_sessions.id", "asc")
    .limit(limit)
    .forUpdate("checkout_sessions")
    .skipLocked()
    .execute();

  if (due.length === 0) return [];

  return trx
    .updateTable("checkout_sessions")
    .set({ status: "expired" })
    .where(
      "id",
      "in",
      due.map((row) => row.id),
    )
    .where("status", "in", ["open", "redirected"])
    .returning(checkoutSessionColumns)
    .execute();
}
