import type { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { MerchantAuditLogSchema } from "./schemas.js";

export const MerchantAuditLogListResponseSchema = pageSchema(MerchantAuditLogSchema);
export type MerchantAuditLogListResponse = z.infer<typeof MerchantAuditLogListResponseSchema>;
