import type { z } from "zod";
import { SessionSchema } from "../auth/schemas.js";
import { pageSchema } from "../common/pagination.js";

export const SessionListResponseSchema = pageSchema(SessionSchema);
export type SessionListResponse = z.infer<typeof SessionListResponseSchema>;
