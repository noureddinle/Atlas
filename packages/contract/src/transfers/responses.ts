import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { TransferSchema } from "./schemas.js";

export const TransferResponseSchema = z.strictObject({ transfer: TransferSchema });
export type TransferResponse = z.infer<typeof TransferResponseSchema>;

export const TransferListResponseSchema = pageSchema(TransferSchema);
export type TransferListResponse = z.infer<typeof TransferListResponseSchema>;
