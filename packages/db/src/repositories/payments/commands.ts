import { randomUUID } from "node:crypto";
import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { lockMerchantById } from "../merchants/queries.js";
import { paymentColumns } from "./columns.js";
import {
  lockPaymentAcceptanceContext,
  lockPaymentCustomer,
  lockPaymentLink,
} from "./eligibility.js";
import { PaymentError, PaymentIdempotencyConflictError } from "./errors.js";
import { appendPaymentRequestEvent } from "./history.js";
import { preparePaymentIntent } from "./intent.js";
import { findPaymentById } from "./queries.js";
import type { CreatePaymentInput, PaymentCommandResult } from "./types.js";

export async function createPayment(
  trx: Transaction<Database>,
  input: CreatePaymentInput,
): Promise<PaymentCommandResult> {
  const intent = preparePaymentIntent(input);

  if (!(await lockMerchantById(trx, intent.merchant_id))) {
    throw new PaymentError("merchant_not_found");
  }

  const previous = await trx
    .selectFrom("payments")
    .select(["id", "request_hash", "customer_id"])
    .where("merchant_id", "=", intent.merchant_id)
    .where("mode", "=", intent.mode)
    .where("idempotency_key", "=", intent.idempotency_key)
    .executeTakeFirst();

  if (previous) {
    if (
      previous.request_hash !== intent.request_hash ||
      (
        intent.customer_id !== null &&
        previous.customer_id !== intent.customer_id
      )
    ) {
      throw new PaymentIdempotencyConflictError();
    }

    const payment = await findPaymentById(trx, {
      ...intent,
      payment_id: previous.id,
    });

    if (
      !payment ||
      payment.wallet_id !== intent.wallet_id ||
      payment.amount_minor !== intent.amount_minor ||
      payment.currency !== intent.currency ||
      payment.payment_link_id !== intent.payment_link_id
    ) {
      throw new PaymentIdempotencyConflictError();
    }

    return { payment, replayed: true };
  }

  await lockPaymentCustomer(trx, intent);

  const context = await lockPaymentAcceptanceContext(trx, intent);
  await lockPaymentLink(trx, intent);

  const paymentId = randomUUID();

  const payment = await trx
    .insertInto("payments")
    .values({
      id: paymentId,
      merchant_id: intent.merchant_id,
      mode: intent.mode,
      payment_provider_id: context.merchantProviderAccount.payment_provider_id,
      merchant_payment_provider_account_id: context.merchantProviderAccount.id,
      wallet_id: context.wallet.id,
      payment_link_id: intent.payment_link_id,
      customer_id: intent.customer_id,
      amount_minor: intent.amount_minor,
      currency: intent.currency,
      idempotency_key: intent.idempotency_key,
      request_hash: intent.request_hash,
      order_ref: `pay_${intent.mode}_${paymentId.replaceAll("-", "")}`,
      status: "created",
    })
    .returning(paymentColumns)
    .executeTakeFirstOrThrow();

  await appendPaymentRequestEvent(trx, payment, null);

  await appendAuditLog(trx, {
    merchant_id: intent.merchant_id,
    actor: intent.actor,
    action: "payment.created",
    target: { kind: "payment", id: payment.id },
    metadata: {
      mode: intent.mode,
      ...(intent.request_id === undefined
        ? {}
        : { request_id: intent.request_id }),
    },
  });

  return { payment, replayed: false };
}