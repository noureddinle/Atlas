import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import {
  normalizeLedgerActor,
  normalizeLedgerScope,
  normalizeLedgerUuid,
} from "../ledger/validation.js";
import { lockMerchantById } from "../merchants/queries.js";
import { createPayment } from "../payments/commands.js";
import { claimPaymentForProcessing } from "../payments/processing.js";
import { findPaymentById } from "../payments/queries.js";
import { assertPrintableKey, assertSha256Hex, merchantMayOperate } from "../shared/validation.js";
import { checkoutContactColumns, checkoutSessionColumns } from "./columns.js";
import { attachCheckoutPayment } from "./commands.js";
import { CheckoutSessionError } from "./errors.js";
import { lockCheckoutInvoice } from "./invoices.js";
import type {
  CheckoutPaymentDispatch,
  CheckoutTokenTarget,
  PrepareCheckoutPaymentInput,
  RecordCheckoutRedirectInput,
} from "./types.js";
import { assertCheckoutCustomer } from "./validation.js";

/** Recheck token, merchant, state and database time under the mutation locks. */
export async function lockCheckoutSessionForPayment(
  trx: Transaction<Database>,
  input: CheckoutTokenTarget,
) {
  const scope = normalizeLedgerScope(input);
  const id = normalizeLedgerUuid(input.checkout_session_id);
  assertSha256Hex(input.public_token_hash, "Checkout token digest");
  const merchant = await lockMerchantById(trx, scope.merchant_id);
  if (!merchant) throw new CheckoutSessionError("session_not_found");
  if (!merchantMayOperate(merchant, scope.mode))
    throw new CheckoutSessionError("merchant_not_eligible");
  await lockCheckoutInvoice(trx, { ...scope, checkout_session_id: id });
  const row = await trx
    .selectFrom("checkout_sessions")
    .select([...checkoutSessionColumns, ...checkoutContactColumns, "payment_redirect_encrypted"])
    .select(sql<boolean>`expires_at <= statement_timestamp()`.as("is_expired"))
    .where("id", "=", id)
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("public_token", "=", input.public_token_hash)
    .forUpdate()
    .executeTakeFirst();
  if (!row) throw new CheckoutSessionError("session_not_found");
  if (row.status !== "open" && row.status !== "redirected")
    throw new CheckoutSessionError("session_not_open");
  if (row.is_expired) throw new CheckoutSessionError("session_expired");
  if (row.wallet_id === null) throw new CheckoutSessionError("wallet_binding_missing");
  return row;
}

type CheckoutCustomerResolver = (
  trx: Transaction<Database>,
  input: Pick<PrepareCheckoutPaymentInput, "merchant_id" | "mode" | "actor" | "request_id"> & {
    customer: NonNullable<PrepareCheckoutPaymentInput["customer"]>;
  },
) => Promise<string | null>;

export async function prepareCheckoutPayment(
  trx: Transaction<Database>,
  input: PrepareCheckoutPaymentInput,
  resolveCustomer?: CheckoutCustomerResolver,
): Promise<CheckoutPaymentDispatch> {
  const locked = await lockCheckoutSessionForPayment(trx, input);
  const actor = normalizeLedgerActor(input.actor);
  assertPrintableKey(input.idempotency_key, "Checkout payment key");

  const customer = input.customer ?? {};
  assertCheckoutCustomer(customer);

  const {
    is_expired: _expired,
    payment_redirect_encrypted,
    customer_email,
    customer_name,
    customer_phone,
    ...session
  } = locked;

  const scope = {
    merchant_id: session.merchant_id,
    mode: session.mode,
  };

  if (session.payment_id !== null) {
    const existing = await findPaymentById(trx, {
      ...scope,
      payment_id: session.payment_id,
    });

    if (
      !existing ||
      existing.customer_id !== session.customer_id ||
      existing.invoice_id !== session.invoice_id
    ) {
      throw new CheckoutSessionError("payment_mismatch");
    }

    if (existing.status === "created" || existing.status === "pending") {
      if (
        (customer.email !== undefined && customer.email !== customer_email) ||
        (customer.phone !== undefined && customer.phone !== customer_phone) ||
        (customer.name !== undefined && customer.name !== customer_name)
      ) {
        throw new CheckoutSessionError("customer_conflict");
      }

      const claim = await claimPaymentForProcessing(trx, {
        ...scope,
        payment_id: existing.id,
        actor,
      });

      return {
        ...claim,
        session,
        redirect_encrypted: payment_redirect_encrypted,
      };
    }

    if (existing.status !== "failed" && existing.status !== "canceled") {
      throw new CheckoutSessionError("payment_in_progress");
    }
  }

  if (session.wallet_id === null || session.currency !== "MAD") {
    throw new CheckoutSessionError("wallet_binding_missing");
  }

  let customerId = session.customer_id;

  if (customerId === null && resolveCustomer !== undefined) {
    const email = customer.email ?? customer_email;
    const phone = customer.phone ?? customer_phone;
    const name = customer.name ?? customer_name;

    const details = {
      ...(email === null ? {} : { email }),
      ...(phone === null ? {} : { phone }),
      ...(name === null ? {} : { name }),
    };

    assertCheckoutCustomer(details);

    const resolvedId = await resolveCustomer(trx, {
      ...scope,
      actor,
      ...(input.request_id === undefined ? {} : { request_id: input.request_id }),
      customer: details,
    });

    customerId = resolvedId === null ? null : normalizeLedgerUuid(resolvedId);
  }

  const created = await createPayment(trx, {
    ...scope,
    actor,
    wallet_id: session.wallet_id,
    ...(session.payment_link_id === null && session.invoice_id === null
      ? {}
      : { checkout_session_id: session.id }),
    ...(session.invoice_id === null ? {} : { invoice_id: session.invoice_id }),
    amount_minor: session.amount_minor,
    currency: "MAD",
    idempotency_key: input.idempotency_key,
    ...(session.payment_link_id === null ? {} : { payment_link_id: session.payment_link_id }),
    ...(customerId === null ? {} : { customer_id: customerId }),
  });

  if (created.payment.status !== "created" && created.payment.status !== "pending") {
    throw new CheckoutSessionError("session_not_open");
  }

  if (session.customer_id === null && customerId !== null) {
    await trx
      .updateTable("checkout_sessions")
      .set({ customer_id: customerId })
      .where("id", "=", session.id)
      .where("merchant_id", "=", scope.merchant_id)
      .where("mode", "=", scope.mode)
      .where("customer_id", "is", null)
      .returning("id")
      .executeTakeFirstOrThrow();
  }

  const attached = await attachCheckoutPayment(trx, {
    ...scope,
    checkout_session_id: session.id,
    payment_id: created.payment.id,
  });

  if (customer.email !== undefined || customer.phone !== undefined || customer.name !== undefined) {
    await trx
      .updateTable("checkout_sessions")
      .set({
        ...(customer.email === undefined ? {} : { customer_email: customer.email }),
        ...(customer.phone === undefined ? {} : { customer_phone: customer.phone }),
        ...(customer.name === undefined ? {} : { customer_name: customer.name }),
      })
      .where("id", "=", session.id)
      .where("merchant_id", "=", scope.merchant_id)
      .where("mode", "=", scope.mode)
      .execute();
  }

  const claim = await claimPaymentForProcessing(trx, {
    ...scope,
    payment_id: created.payment.id,
    actor,
  });

  return { ...claim, session: attached.session, redirect_encrypted: null };
}

/** First recorded redirect wins, including concurrent recovery responses. */
export async function recordCheckoutPaymentRedirect(
  trx: Transaction<Database>,
  input: RecordCheckoutRedirectInput,
): Promise<string> {
  const scope = normalizeLedgerScope(input);
  const id = normalizeLedgerUuid(input.checkout_session_id);
  const paymentId = normalizeLedgerUuid(input.payment_id);
  if (
    typeof input.redirect_encrypted !== "string" ||
    Buffer.byteLength(input.redirect_encrypted) < 1 ||
    Buffer.byteLength(input.redirect_encrypted) > 524288
  )
    throw new RangeError("Invalid encrypted checkout redirect");
  if (!(await lockMerchantById(trx, scope.merchant_id)))
    throw new CheckoutSessionError("session_not_found");
  const row = await trx
    .selectFrom("checkout_sessions")
    .select(["payment_id", "payment_redirect_encrypted"])
    .where("id", "=", id)
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .forUpdate()
    .executeTakeFirst();
  if (!row) throw new CheckoutSessionError("session_not_found");
  if (row.payment_id !== paymentId) throw new CheckoutSessionError("payment_mismatch");
  if (row.payment_redirect_encrypted !== null) return row.payment_redirect_encrypted;
  await trx
    .updateTable("checkout_sessions")
    .set({ payment_redirect_encrypted: input.redirect_encrypted })
    .where("id", "=", id)
    .execute();
  return input.redirect_encrypted;
}
