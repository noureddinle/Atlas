import { z } from "zod";

/** A person's verification result never establishes business approval. */
export const KycStatusSchema = z.enum(["pending", "in_review", "verified", "rejected", "expired"]);
export type KycStatus = z.infer<typeof KycStatusSchema>;
