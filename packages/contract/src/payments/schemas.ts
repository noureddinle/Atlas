import { paymentStatuses } from "@software/shared/payments";
import { z } from "zod";

export const PaymentStatusSchema = z.enum(paymentStatuses);
export type PaymentStatus = z.infer<typeof PaymentStatusSchema>;
