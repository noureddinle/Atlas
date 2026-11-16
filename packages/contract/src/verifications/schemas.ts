import { z } from "zod";

export const VerificationStatusSchema = z.enum(["pending", "verified", "rejected", "expired"]);
export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;

/** Origin of verification evidence, configured by the server. */
export const VerificationProviderEnvironmentSchema = z.enum(["sandbox", "production"]);
export type VerificationProviderEnvironment = z.infer<typeof VerificationProviderEnvironmentSchema>;

export const VerificationCaseKindSchema = z.enum(["kyb", "kyc"]);
export type VerificationCaseKind = z.infer<typeof VerificationCaseKindSchema>;

export const VerificationCaseStatusSchema = z.enum([
  "pending",
  "in_review",
  "completed",
  "verified",
  "rejected",
  "expired",
]);
export type VerificationCaseStatus = z.infer<typeof VerificationCaseStatusSchema>;
