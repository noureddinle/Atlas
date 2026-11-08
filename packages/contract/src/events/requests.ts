import type { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { MerchantModeParamsSchema } from "../common/params.js";

export const EventParamsSchema = MerchantModeParamsSchema.extend({ eventId: UuidSchema });
export type EventParams = z.infer<typeof EventParamsSchema>;
