import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { SettlementLineSchema, SettlementSchema } from "./schemas.js";

export const SettlementResponseSchema = z.strictObject({ settlement: SettlementSchema });
export type SettlementResponse = z.infer<typeof SettlementResponseSchema>;

export const SettlementListResponseSchema = pageSchema(SettlementSchema);
export type SettlementListResponse = z.infer<typeof SettlementListResponseSchema>;

export const SettlementLineListResponseSchema = pageSchema(SettlementLineSchema);
export type SettlementLineListResponse = z.infer<typeof SettlementLineListResponseSchema>;
