import { z } from "zod";
import { pageSchema } from "../common/index.js";
import { PotBalanceSchema, PotSchema } from "./schemas.js";
import { PotTransferSchema } from "./transfers.js";

export const PotResponseSchema = z.strictObject({
  pot: PotSchema,
});
export type PotResponse = z.infer<typeof PotResponseSchema>;

export const PotListResponseSchema = pageSchema(PotSchema);
export type PotListResponse = z.infer<typeof PotListResponseSchema>;

export const PotBalanceResponseSchema = z.strictObject({
  pot: PotSchema,
  balance: PotBalanceSchema,
});
export type PotBalanceResponse = z.infer<typeof PotBalanceResponseSchema>;

export const PotTransferResponseSchema = z.strictObject({
  transfer: PotTransferSchema,
});
export type PotTransferResponse = z.infer<typeof PotTransferResponseSchema>;

export const PotTransferListResponseSchema = pageSchema(PotTransferSchema);
export type PotTransferListResponse = z.infer<
  typeof PotTransferListResponseSchema
>;