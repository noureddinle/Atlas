import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";

export const SessionParamsSchema = z.strictObject({ sessionId: UuidSchema });
export type SessionParams = z.infer<typeof SessionParamsSchema>;
