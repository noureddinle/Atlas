import { z } from "zod";

export const EchoBodySchema = z.strictObject({ message: z.string().min(1).max(1000) });
export type EchoBody = z.infer<typeof EchoBodySchema>;
