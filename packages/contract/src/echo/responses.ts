import type { z } from "zod";
import { EchoBodySchema } from "./requests.js";

export const EchoResponseSchema = EchoBodySchema;
export type EchoResponse = z.infer<typeof EchoResponseSchema>;
