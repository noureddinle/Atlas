import type { Payment as PaymentDto } from "@software/contract";
import { PaymentSchema } from "@software/contract";
import type { Payment } from "@software/db";

export function toPaymentDto(payment: Payment): PaymentDto {
  return PaymentSchema.parse({
    id: payment.id,
    merchantId: payment.merchant_id,
    walletId: payment.wallet_id,
    customerId: payment.customer_id,
    paymentLinkId: payment.payment_link_id,
    invoiceId: payment.invoice_id,
    mode: payment.mode,
    status: payment.status,
    amountMinor: payment.amount_minor.toString(),
    amountRefundedMinor: payment.amount_refunded_minor.toString(),
    currency: payment.currency,
    orderRef: payment.order_ref,
    failureCode: payment.failure_code,
    succeededAt: payment.succeeded_at?.toISOString() ?? null,
    createdAt: payment.created_at.toISOString(),
    updatedAt: payment.updated_at.toISOString(),
    version: payment.version,
  });
}
