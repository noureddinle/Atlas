import { z } from "zod";
import { pageSchema } from "../common/index.js";
import { EarmarkSchema } from "./schemas.js";

export const EarmarkResponseSchema = z.strictObject({
  earmark: EarmarkSchema,
});
export type EarmarkResponse = z.infer<typeof EarmarkResponseSchema>;

export const EarmarkListResponseSchema = pageSchema(EarmarkSchema);
export type EarmarkListResponse = z.infer<typeof EarmarkListResponseSchema>;