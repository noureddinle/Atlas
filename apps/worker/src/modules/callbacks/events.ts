import { CheckoutSessionSchema } from "@software/contract";
import { appendOutboxEvent, type DatabaseTransaction } from "@software/db";
import { toPaymentDto } from "../payments/index.js";
import type { processPaymentCallback } from "./processing.js";

export async function appendCallbackEvents(
  trx: DatabaseTransaction,
  result: Awaited<ReturnType<typeof processPaymentCallback>>,
): Promise<number> {
  let eventsCreated = 0;

  if (result.paymentChanged) {
    const payment = result.payment;

    await appendOutboxEvent(trx, {
      merchant_id: payment.merchant_id,
      mode: payment.mode,
      type: `payment.${payment.status}`,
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
      mode: session.mode,
      type: "checkout.completed",
      data: {
        checkoutSession: CheckoutSessionSchema.parse({
          id: session.id,
          merchantId: session.merchant_id,
          mode: session.mode,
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

  return eventsCreated;
}
