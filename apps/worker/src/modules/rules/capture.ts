import { type Payment, PaymentResponseSchema } from "@atlas/contract";

export interface CapturedPayment {
  payment: Payment;
  capturedAt: Date;
}

export function readCapturedPayment(data: unknown): CapturedPayment | undefined {
  const parsed = PaymentResponseSchema.safeParse(data);
  if (!parsed.success) return undefined;

  const { payment } = parsed.data;
  if (payment.status !== "succeeded" || payment.succeededAt === null) return undefined;

  const capturedAt = new Date(payment.succeededAt);
  return Number.isNaN(capturedAt.getTime()) ? undefined : { payment, capturedAt };
}
