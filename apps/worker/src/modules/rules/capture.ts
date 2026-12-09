import { type Payment, PaymentResponseSchema } from "@atlas/contract";
import type { OutboxEvent } from "@atlas/db";

export interface CapturedPayment {
  payment: Payment;
  capturedAt: Date | null;
}

export function readCapturedPayment(
  event: Pick<OutboxEvent, "data" | "merchant_id" | "source_occurred_at">,
): CapturedPayment | undefined {
  const parsed = PaymentResponseSchema.safeParse(event.data);
  if (!parsed.success) return undefined;

  const { payment } = parsed.data;
  if (payment.status !== "succeeded" || payment.merchantId.toLowerCase() !== event.merchant_id) {
    return undefined;
  }

  return { payment, capturedAt: event.source_occurred_at };
}
