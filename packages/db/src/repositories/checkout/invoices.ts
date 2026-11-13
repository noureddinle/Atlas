import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockInvoiceForCollection } from "../invoices/collection.js";
import { lockInvoiceContext } from "../invoices/context.js";
import { billingScope, billingUuid } from "../shared/billing.js";
import type {
  CheckoutSessionTarget,
  CreateCheckoutSessionInput,
  CreatePricedCheckoutSessionInput,
} from "./types.js";

/** Resolve invoice data once under its mutation locks; never recalculate its VAT. */
export async function resolveCheckoutCreation(
  trx: Transaction<Database>,
  input: CreateCheckoutSessionInput,
): Promise<Omit<CreatePricedCheckoutSessionInput, "invoice_id"> & { invoice_id: string | null }> {
  if (input.invoice_id === undefined) return { ...input, invoice_id: null };
  const { invoice_id, ...options } = input;
  for (const field of [
    "amount_minor",
    "currency",
    "customer_id",
    "payment_link_id",
    "line_items",
    "tax_calculation",
    "default_tax_rate_id",
  ] as const) {
    if (options[field] !== undefined)
      throw new RangeError("Invoice checkout cannot override invoice terms");
  }
  const { invoice, amount_minor } = await lockInvoiceForCollection(trx, {
    ...billingScope(input),
    invoice_id: billingUuid(invoice_id),
  });
  return {
    ...options,
    invoice_id: invoice.id,
    amount_minor,
    currency: "MAD",
    customer_id: invoice.customer_id,
    line_items: [
      {
        name: invoice.number ? `Invoice ${invoice.number}` : "Invoice payment",
        quantity: 1,
        unit_amount_minor: amount_minor,
      },
    ],
  };
}

/** Caller holds the merchant lock. Read the immutable origin before locking the session. */
export async function lockCheckoutInvoice(
  trx: Transaction<Database>,
  input: CheckoutSessionTarget,
) {
  const session = await trx
    .selectFrom("checkout_sessions")
    .select("invoice_id")
    .where("id", "=", input.checkout_session_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("mode", "=", input.mode)
    .executeTakeFirst();
  if (session?.invoice_id)
    await lockInvoiceContext(trx, { ...input, invoice_id: session.invoice_id });
}
