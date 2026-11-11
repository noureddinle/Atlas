import { type Refund as RefundDto, RefundSchema } from "@software/contract";
import { type DatabaseClient, findPaymentById, type Refund, type RefundScope } from "@software/db";
import { AppError } from "@software/shared";

export function toRefundDto(refund: Refund, owner: RefundScope & { currency: string }): RefundDto {
  return RefundSchema.parse({
    id: refund.id,
    merchantId: owner.merchant_id,
    paymentId: refund.payment_id,
    mode: owner.mode,
    status: refund.status,
    amountMinor: refund.amount_minor.toString(),
    currency: owner.currency,
    createdAt: refund.created_at.toISOString(),
    updatedAt: refund.updated_at.toISOString(),
  });
}

export function createRefundDtoMapper(db: DatabaseClient) {
  return async function toDto(
    refund: Refund,
    scope: RefundScope,
    client: DatabaseClient = db,
  ): Promise<RefundDto> {
    if (
      (refund.merchant_id !== null && refund.merchant_id !== scope.merchant_id) ||
      (refund.mode !== null && refund.mode !== scope.mode)
    ) {
      throw new AppError("not_found", "Refund not found.");
    }
    // Historical rows may omit currency. Read it from the scoped owning payment.
    const currency =
      refund.currency ??
      (await findPaymentById(client, { ...scope, payment_id: refund.payment_id }))?.currency;
    if (currency === undefined) throw new AppError("not_found", "Refund payment not found.");
    return toRefundDto(refund, { ...scope, currency });
  };
}

export type RefundDtoMapper = ReturnType<typeof createRefundDtoMapper>;
