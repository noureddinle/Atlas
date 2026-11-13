import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { billingUuid } from "../shared/billing.js";
import { lockInvoiceContext } from "./context.js";
import { InvoiceError } from "./errors.js";
import { getInvoiceBalance } from "./queries.js";
import type { InvoiceTarget } from "./types.js";

/** The caller holds the invoice lock. Unknown provider outcomes still reserve collection. */
export async function hasUnsettledInvoicePayment(
  trx: Transaction<Database>,
  input: InvoiceTarget & { exclude_payment_id?: string },
): Promise<boolean> {
  let query = trx
    .selectFrom("payments")
    .select("payments.id")
    .where("payments.invoice_id", "=", input.invoice_id)
    .where("payments.merchant_id", "=", input.merchant_id)
    .where("payments.mode", "=", input.mode)
    .where((eb) =>
      eb.or([
        eb("payments.status", "in", ["created", "pending"]),
        eb.and([
          eb("payments.status", "in", ["succeeded", "partially_refunded", "refunded"]),
          eb.not(
            eb.exists(
              eb
                .selectFrom("invoice_payments")
                .select("invoice_payments.id")
                .whereRef("invoice_payments.payment_id", "=", "payments.id"),
            ),
          ),
        ]),
      ]),
    );
  if (input.exclude_payment_id !== undefined)
    query = query.where("payments.id", "!=", billingUuid(input.exclude_payment_id));
  return (await query.executeTakeFirst()) !== undefined;
}

/** Lock merchant, optional subscription and invoice before checkout/payment mutation. */
export async function lockInvoiceForCollection(
  trx: Transaction<Database>,
  input: InvoiceTarget & {
    amount_minor?: bigint;
    currency?: string;
    customer_id?: string | null;
    exclude_payment_id?: string;
  },
) {
  const invoice = await lockInvoiceContext(trx, input, true);
  if (
    !invoice.issued_at ||
    !["open", "uncollectible"].includes(invoice.status) ||
    invoice.currency !== "MAD"
  )
    throw new InvoiceError("invoice_not_payable");
  if (
    (input.customer_id !== undefined && input.customer_id !== invoice.customer_id) ||
    (input.currency !== undefined && input.currency !== invoice.currency)
  )
    throw new InvoiceError("payment_not_eligible");
  const balance = await getInvoiceBalance(trx, input);
  if (!balance || balance.remaining_minor <= 0n) throw new InvoiceError("invoice_not_payable");
  if (input.amount_minor !== undefined && input.amount_minor > balance.remaining_minor)
    throw new InvoiceError("collection_balance_changed");
  if (await hasUnsettledInvoicePayment(trx, input)) throw new InvoiceError("payment_in_progress");
  return { invoice, amount_minor: balance.remaining_minor };
}
