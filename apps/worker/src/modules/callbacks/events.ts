import { CheckoutSessionSchema } from "@atlas/contract";
import { appendOutboxEvent, type DatabaseTransaction, type OutboxEvent } from "@atlas/db";
import { appendInvoiceEvent } from "../invoices/index.js";
import { toPaymentDto } from "../payments/index.js";
import { appendSubscriptionStatusEvent } from "../subscriptions/index.js";
import type { processPaymentCallback } from "./processing.js";

export async function appendCallbackEvents(
  trx: DatabaseTransaction,
  result: Awaited<ReturnType<typeof processPaymentCallback>>,
) {
  let eventsCreated = 0;
  let paymentEvent: OutboxEvent | null = null;

  if (result.paymentChanged) {
    const payment = result.payment;

    paymentEvent = await appendOutboxEvent(trx, {
      merchant_id: payment.merchant_id,
      type: `payment.${payment.status}`,
      source_occurred_at: result.providerCapturedAt,
      data: {
        payment: toPaymentDto(payment),
      },
    });

    eventsCreated++;
  }

  if (result.checkout?.changed) {
    const session = result.checkout.session;

    await appendOutboxEvent(trx, {
      merchant_id: session.merchant_id,
      type: "checkout.completed",
      data: {
        checkoutSession: CheckoutSessionSchema.parse({
          id: session.id,
          merchantId: session.merchant_id,
          status: session.status,
          paymentId: session.payment_id,
          customerId: session.customer_id,
          paymentLinkId: session.payment_link_id,
          invoiceId: session.invoice_id,
          amountMinor: session.amount_minor.toString(),
          currency: session.currency,
          locale: session.locale,
          expiresAt: session.expires_at.toISOString(),
          completedAt: session.completed_at?.toISOString() ?? null,
          createdAt: session.created_at.toISOString(),
        }),
      },
    });

    eventsCreated++;
  }

  if (result.invoicePaidChanged && result.invoicePayment) {
    await appendInvoiceEvent(trx, result.invoicePayment.invoice, "invoice.paid");
    eventsCreated++;
  }

  if (result.subscriptionChange) {
    const { subscription, previousStatus } = result.subscriptionChange;
    eventsCreated += Number(await appendSubscriptionStatusEvent(trx, subscription, previousStatus));
  }

  return { eventsCreated, paymentEvent };
}
