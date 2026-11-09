import { z } from "zod";

export const VerificationStatusSchema = z.enum(["pending", "verified", "rejected", "expired"]);
export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;
