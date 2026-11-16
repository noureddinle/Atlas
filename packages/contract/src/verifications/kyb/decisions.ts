import { z } from "zod";

export const KybDecisionSchema = z.enum([
  "approved",
  "rejected",
  "action_required",
]);
export type KybDecision = z.infer<typeof KybDecisionSchema>;

export const KybRejectionReasonCodeSchema = z.enum([
  "company_not_found",
  "company_inactive",
  "sanctions_confirmed",
  "prohibited_activity",
  "country_not_supported",
  "provider_rejected",
]);
export type KybRejectionReasonCode = z.infer<
  typeof KybRejectionReasonCodeSchema
>;

export const KybActionRequiredReasonCodeSchema = z.enum([
  "missing_information",
  "name_mismatch",
  "registration_mismatch",
  "owner_missing",
  "owner_not_verified",
  "document_invalid",
  "sanctions_possible_match",
  "pep_match",
  "activity_needs_clarification",
]);
export type KybActionRequiredReasonCode = z.infer<
  typeof KybActionRequiredReasonCodeSchema
>;

export const KybReasonCodeSchema = z.enum([
  ...KybRejectionReasonCodeSchema.options,
  ...KybActionRequiredReasonCodeSchema.options,
]);
export type KybReasonCode = z.infer<typeof KybReasonCodeSchema>;

const decisionVersions = {
  rulesetVersion: z.string().trim().min(1).max(128),
  policyVersion: z.string().trim().min(1).max(128),
};

/** Internal policy result used for persistence and audit. */
export const KybDecisionResultSchema = z.discriminatedUnion("decision", [
  z.strictObject({
    ...decisionVersions,
    decision: z.literal("approved"),
    reasons: z.tuple([]),
  }),
  z.strictObject({
    ...decisionVersions,
    decision: z.literal("rejected"),
    reasons: z
      .array(KybRejectionReasonCodeSchema)
      .min(1)
      .max(KybRejectionReasonCodeSchema.options.length),
  }),
  z.strictObject({
    ...decisionVersions,
    decision: z.literal("action_required"),
    reasons: z
      .array(KybActionRequiredReasonCodeSchema)
      .min(1)
      .max(KybActionRequiredReasonCodeSchema.options.length),
  }),
]);

export type KybDecisionResult = z.infer<typeof KybDecisionResultSchema>;