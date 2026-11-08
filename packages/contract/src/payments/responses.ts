import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { PaymentEventSchema, PaymentSchema } from "./schemas.js";

export const PaymentResponseSchema = z.strictObject({ payment: PaymentSchema });
export type PaymentResponse = z.infer<typeof PaymentResponseSchema>;

export const PaymentListResponseSchema = pageSchema(PaymentSchema);
export type PaymentListResponse = z.infer<typeof PaymentListResponseSchema>;

export const PaymentEventListResponseSchema = pageSchema(PaymentEventSchema);
export type PaymentEventListResponse = z.infer<typeof PaymentEventListResponseSchema>;
