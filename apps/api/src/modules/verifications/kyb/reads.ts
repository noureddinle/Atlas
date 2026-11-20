import {
  KybActionRequiredReasonCodeSchema,
  KybDecisionResultSchema,
  MerchantKybResponseSchema,
} from "@atlas/contract";
import {
  type DatabaseTransaction,
  findCaseKybDecision,
  findLatestVerificationCase,
  type Merchant,
} from "@atlas/db";
import type { VerificationProvider } from "@atlas/gateways";
import { toKybMerchantReasons } from "./mappers.js";

export interface MerchantKybSnapshotInput {
  readonly merchant: Readonly<Pick<Merchant, "id" | "status">>;
  readonly provider: Readonly<Pick<VerificationProvider, "code" | "environment">> | undefined;
}

/** The caller authorizes merchant access and supplies the read transaction. */
export async function readMerchantKybSnapshot(
  trx: DatabaseTransaction,
  { merchant, provider }: MerchantKybSnapshotInput,
) {
  if (!provider) return { verification: undefined, assessment: null };

  const latest = await findLatestVerificationCase(trx, {
    merchant_id: merchant.id,
    provider_environment: provider.environment,
    kind: "kyb",
  });

  const verification = latest?.provider_code === provider.code ? latest : undefined;
  const stored =
    verification && (verification.status === "completed" || verification.status === "rejected")
      ? await findCaseKybDecision(trx, {
          merchant_id: merchant.id,
          verification_id: verification.id,
        })
      : undefined;

  const decision = stored
    ? KybDecisionResultSchema.parse({
        decision: stored.decision,
        reasons: stored.reasons,
        rulesetVersion: stored.ruleset_version,
        policyVersion: stored.policy_version,
      })
    : undefined;

  const reasons =
    decision && stored
      ? toKybMerchantReasons(
          decision,
          KybActionRequiredReasonCodeSchema.array().parse(stored.merchant_fixable_reasons),
        )
      : [];

  return {
    verification,
    assessment: MerchantKybResponseSchema.parse({
      verificationId: verification?.id ?? null,
      providerEnvironment: provider.environment,
      status: decision?.decision ?? "pending",
      reasons,
      productionApproved: merchant.status === "approved",
    }),
  };
}
