import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { AccountApplicationSchema } from "./schemas.js";

export const AccountApplicationResponseSchema = z.strictObject({
  accountApplication: AccountApplicationSchema,
});
export type AccountApplicationResponse = z.infer<typeof AccountApplicationResponseSchema>;

export const AccountApplicationListResponseSchema = pageSchema(AccountApplicationSchema);
export type AccountApplicationListResponse = z.infer<typeof AccountApplicationListResponseSchema>;
