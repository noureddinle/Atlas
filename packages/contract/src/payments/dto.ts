import { type Static, Type } from "@sinclair/typebox";
import { paymentStatuses } from "@software/shared/payments";

export const PaymentStatusSchema = Type.Union(
  paymentStatuses.map((status) => Type.Literal(status)),
);
export type PaymentStatus = Static<typeof PaymentStatusSchema>;
