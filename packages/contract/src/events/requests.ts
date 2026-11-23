import type { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { MerchantParamsSchema } from "../common/params.js";

export const EventParamsSchema = MerchantParamsSchema.extend({ eventId: UuidSchema });
export type EventParams = z.infer<typeof EventParamsSchema>;
