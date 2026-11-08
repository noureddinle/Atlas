import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { MerchantEventSchema } from "./schemas.js";

export const EventResponseSchema = z.strictObject({ event: MerchantEventSchema });
export type EventResponse = z.infer<typeof EventResponseSchema>;

export const EventListResponseSchema = pageSchema(MerchantEventSchema);
export type EventListResponse = z.infer<typeof EventListResponseSchema>;
