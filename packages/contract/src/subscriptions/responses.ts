import { z } from "zod";
import { pageSchema } from "../common/index.js";
import { SubscriptionSchema } from "./schemas.js";

export const SubscriptionResponseSchema = z.strictObject({ subscription: SubscriptionSchema });
export type SubscriptionResponse = z.infer<typeof SubscriptionResponseSchema>;
export const SubscriptionListResponseSchema = pageSchema(SubscriptionSchema);
export type SubscriptionListResponse = z.infer<typeof SubscriptionListResponseSchema>;
