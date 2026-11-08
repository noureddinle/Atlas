import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { PayoutSchema } from "./schemas.js";

export const PayoutResponseSchema = z.strictObject({ payout: PayoutSchema });
export type PayoutResponse = z.infer<typeof PayoutResponseSchema>;

export const PayoutListResponseSchema = pageSchema(PayoutSchema);
export type PayoutListResponse = z.infer<typeof PayoutListResponseSchema>;
