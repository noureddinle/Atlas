import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { billingAuditContext } from "../shared/billing.js";
import {
  cancelSubscription,
  changeSubscriptionStatus,
  lockSubscriptionById,
  type Subscription,
} from "../subscriptions/index.js";
import { lockInvoiceContext } from "./context.js";
import { InvoiceError } from "./errors.js";
import type { InvoiceDocumentInput } from "./types.js";

export async function activateSubscriptionFromInvoice(
  trx: Transaction<Database>,
  input: InvoiceDocumentInput,
): Promise<Subscription | undefined> {
  billingAuditContext(input);

  const invoice = await lockInvoiceContext(trx, input);

  if (
    invoice.subscription_id === null ||
    invoice.status !== "paid" ||
    invoice.issued_at === null ||
    invoice.paid_at === null
  ) {
    return undefined;
  }

  const target = {
    merchant_id: invoice.merchant_id,
    mode: invoice.mode,
    subscription_id: invoice.subscription_id,
    actor: input.actor,
    ...(input.request_id === undefined ? {} : { request_id: input.request_id }),
  };

  const subscription = await lockSubscriptionById(trx, target);

  if (!subscription) {
    throw new InvoiceError("subscription_not_billable");
  }

  if (
    !["pending", "past_due"].includes(subscription.status) ||
    invoice.period_start?.getTime() !==
      subscription.current_period_start.getTime() ||
    invoice.period_end?.getTime() !==
      subscription.current_period_end.getTime() ||
    invoice.customer_id !== subscription.customer_id ||
    invoice.currency !== subscription.currency ||
    invoice.subscription_price_id !== subscription.price_id ||
    invoice.subscription_quantity !== subscription.quantity
  ) {
    return subscription;
  }

  if (subscription.cancel_at_period_end) {
    const clock = await sql<{ now: Date }>`
      SELECT clock_timestamp() AS now
    `.execute(trx);
    const now = clock.rows[0]?.now;

    if (now === undefined) {
      throw new Error("Database clock is unavailable");
    }

    if (subscription.current_period_end.getTime() <= now.getTime()) {
      return cancelSubscription(trx, target);
    }
  }

  return changeSubscriptionStatus(trx, {
    ...target,
    status: "active",
    next_invoice_at: subscription.current_period_end,
  });
}