import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import {
  assertBillingText,
  billingAuditContext,
  billingScope,
  billingUuid,
} from "../shared/billing.js";
import { assertValidDate } from "../shared/validation.js";
import { lockSubscriptionById } from "../subscriptions/index.js";
import { insertInvoiceDraft } from "./commands.js";
import { lockInvoiceMerchant } from "./context.js";
import { InvoiceError } from "./errors.js";
import type { CreateSubscriptionInvoiceInput, Invoice } from "./types.js";

export async function createSubscriptionInvoice(
  trx: Transaction<Database>,
  input: CreateSubscriptionInvoiceInput,
): Promise<Invoice> {
  const scope = billingScope(input);
  billingAuditContext(input);
  billingUuid(input.id);
  assertBillingText(input.description, "Subscription invoice description", 4000);
  assertValidDate(input.expected_period_start, "Expected invoice period start");
  await lockInvoiceMerchant(trx, scope, true);
  const subscription = await lockSubscriptionById(trx, {
    ...scope,
    subscription_id: billingUuid(input.subscription_id),
  });
  if (
    !subscription ||
    !["pending", "active", "past_due"].includes(subscription.status) ||
    subscription.current_period_start.getTime() !== input.expected_period_start.getTime()
  )
    throw new InvoiceError("subscription_not_billable");
  return insertInvoiceDraft(
    trx,
    {
      ...scope,
      ...input,
      tax_calculation: subscription.tax_calculation === "rates" ? "rates" : "manual",
      ...(subscription.tax_calculation === "rates"
        ? { default_tax_rate_id: subscription.default_tax_rate_id }
        : {}),
      customer_id: subscription.customer_id,
      currency: subscription.currency,
      period: { start: subscription.current_period_start, end: subscription.current_period_end },
      items: [
        {
          price_id: subscription.price_id,
          quantity: subscription.quantity,
          description: input.description,
        },
        ...(input.additional_items ?? []),
      ],
    },
    subscription.id,
  );
}
