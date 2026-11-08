import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { RefundSchema } from "./schemas.js";

export const RefundResponseSchema = z.strictObject({ refund: RefundSchema });
export type RefundResponse = z.infer<typeof RefundResponseSchema>;

export const RefundListResponseSchema = pageSchema(RefundSchema);
export type RefundListResponse = z.infer<typeof RefundListResponseSchema>;
