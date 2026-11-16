import {
  type KybActionRequiredReasonCode,
  KybActionRequiredReasonCodeSchema,
  type KybDecisionResult,
  KybDecisionResultSchema,
  type KybFacts,
  KybFactsSchema,
  type KybPolicy,
  KybPolicySchema,
  type VerificationCaseStatus,
  VerificationCaseStatusSchema,
} from "@software/contract";
import { sql } from "kysely";
import type { DatabaseClient, DatabaseTransaction } from "../../../client/types.js";
import { appendAuditLog } from "../../audit-logs/commands.js";
import { heldVerificationCase } from "./dispatch.js";
import { lockVerificationCaseById } from "./queries.js";
import type { VerificationCaseLeaseTarget, VerificationCaseTarget } from "./types.js";

export async function findCaseKybDecision(db: DatabaseClient, input: VerificationCaseTarget) {
  return db
    .selectFrom("kyb_decisions")
    .select([
      "id",
      "decision",
      "reasons",
      "ruleset_version",
      "policy_version",
      "decided_by",
      "merchant_fixable_reasons",
    ])
    .where("merchant_id", "=", input.merchant_id)
    .where("verification_id", "=", input.verification_id)
    .orderBy("sequence_number", "desc")
    .executeTakeFirst();
}

export async function recordVerificationCaseResult(
  trx: DatabaseTransaction,
  input: VerificationCaseLeaseTarget & {
    provider_status: string;
    status: VerificationCaseStatus;
    kyb?: {
      decision: KybDecisionResult;
      facts: KybFacts;
      policy: KybPolicy;
      fixableReasons: KybActionRequiredReasonCode[];
    };
  },
) {
  const status = VerificationCaseStatusSchema.parse(input.status);
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(input.provider_status))
    throw new RangeError("Invalid provider status");
  const existing = await lockVerificationCaseById(trx, input);
  if (!existing) return false;
  const evaluation =
    input.kyb === undefined
      ? undefined
      : {
          decision: KybDecisionResultSchema.parse(input.kyb.decision),
          facts: KybFactsSchema.parse(input.kyb.facts),
          policy: KybPolicySchema.parse(input.kyb.policy),
          fixableReasons: input.kyb.fixableReasons.map((r) =>
            KybActionRequiredReasonCodeSchema.parse(r),
          ),
        };
  if (
    evaluation &&
    (existing.kind !== "kyb" ||
      evaluation.policy.providerEnvironment !== existing.provider_environment ||
      evaluation.decision.policyVersion !== evaluation.policy.policyVersion)
  )
    throw new RangeError("KYB evaluation binding mismatch");
  if (existing.kind === "kyb" && ["completed", "rejected"].includes(status) && !evaluation)
    throw new RangeError("Business outcome requires its decision");
  if (existing.kind === "kyc" && status === "completed")
    throw new RangeError("Personal outcome must use KYC status");
  if (evaluation && status === "rejected" && evaluation.decision.decision !== "rejected") {
    throw new RangeError("Provider rejection cannot approve the business");
  }
  const row = await heldVerificationCase(trx, input)
    .set({
      status,
      provider_status: input.provider_status,
      last_synced_at: sql<Date>`statement_timestamp()`,
      lease_token: null,
      lease_expires_at: null,
      ...(status === "pending" || status === "in_review"
        ? {}
        : { hosted_url_encrypted: null, hosted_url_expires_at: null }),
    })
    .returning("id")
    .executeTakeFirst();
  if (!row) return false;
  if (evaluation) {
    const latest = trx
      .selectFrom("kyb_decisions")
      .select("id")
      .where("verification_id", "=", existing.id)
      .orderBy("sequence_number", "desc")
      .limit(1);
    const same = await trx
      .selectFrom("kyb_decisions")
      .select("id")
      .where("id", "in", latest)
      .where("decided_by", "=", "system")
      .where("decision", "=", evaluation.decision.decision)
      .where("ruleset_version", "=", evaluation.decision.rulesetVersion)
      .where(sql<boolean>`facts_snapshot = ${JSON.stringify(evaluation.facts)}::jsonb`)
      .where(sql<boolean>`policy_snapshot = ${JSON.stringify(evaluation.policy)}::jsonb`)
      .where(sql<boolean>`reasons = ${JSON.stringify(evaluation.decision.reasons)}::jsonb`)
      .where(
        sql<boolean>`merchant_fixable_reasons = ${JSON.stringify(evaluation.fixableReasons)}::jsonb`,
      )
      .executeTakeFirst();
    // The lease fences this write; do not turn a duplicate into another assessment.
    if (!same)
      await trx
        .insertInto("kyb_decisions")
        .values({
          verification_id: existing.id,
          merchant_id: existing.merchant_id,
          provider_environment: existing.provider_environment,
          kind: "kyb",
          source_version: input.expected_version,
          decision: evaluation.decision.decision,
          reasons: JSON.stringify(evaluation.decision.reasons),
          facts_snapshot: JSON.stringify(evaluation.facts),
          policy_snapshot: JSON.stringify(evaluation.policy),
          ruleset_version: evaluation.decision.rulesetVersion,
          policy_version: evaluation.decision.policyVersion,
          decided_by: "system",
          note: null,
          merchant_fixable_reasons: JSON.stringify(evaluation.fixableReasons),
        })
        .onConflict((oc) => oc.doNothing())
        .execute();
  }
  if (existing.status !== status || existing.provider_status !== input.provider_status) {
    await appendAuditLog(trx, {
      merchant_id: existing.merchant_id,
      actor: { kind: "system", name: "scheduler" },
      action: "verification.result_applied",
      target: { kind: "verification", id: existing.id },
    });
  }
  return true;
}
