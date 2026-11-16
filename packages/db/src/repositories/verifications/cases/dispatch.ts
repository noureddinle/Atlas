import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import type { DatabaseTransaction } from "../../../client/types.js";
import { verificationCaseColumns } from "./columns.js";
import { lockVerificationCaseById } from "./queries.js";
import type {
  VerificationCase,
  VerificationCaseLeaseTarget,
  VerificationCaseTarget,
} from "./types.js";
import { normalizeVerificationCaseTarget, toVerificationCase } from "./validation.js";

export interface VerificationCaseClaim {
  verification: VerificationCase;
  lease: VerificationCaseLeaseTarget;
  recovery_required: boolean;
}

/** Commit the claim before provider I/O. Every completion must fence this lease. */
export async function claimVerificationCase(
  trx: DatabaseTransaction,
  input: VerificationCaseTarget,
): Promise<VerificationCaseClaim | undefined> {
  const target = normalizeVerificationCaseTarget(input);
  const existing = await lockVerificationCaseById(trx, target);
  if (!existing || (existing.kind === "kyc" && !existing.subject_user_id)) return undefined;
  const token = randomUUID();
  const row = await trx
    .updateTable("verification_cases")
    .set({
      lease_token: token,
      lease_expires_at: sql<Date>`statement_timestamp() + interval '2 minutes'`,
      dispatch_started_at: sql<Date>`coalesce(dispatch_started_at, statement_timestamp())`,
    })
    .where("id", "=", target.verification_id)
    .where("merchant_id", "=", target.merchant_id)
    .where("version", "=", existing.version)
    .where((eb) =>
      eb.or([
        eb("lease_token", "is", null),
        eb("lease_expires_at", "<=", sql<Date>`statement_timestamp()`),
      ]),
    )
    .returning(verificationCaseColumns)
    .executeTakeFirst();
  const verification = toVerificationCase(row);
  if (!verification) return undefined;
  return {
    verification,
    recovery_required: existing.dispatch_started_at !== null && existing.submitted_at === null,
    lease: { ...target, lease_token: token, expected_version: verification.version },
  };
}

export function heldVerificationCase(trx: DatabaseTransaction, input: VerificationCaseLeaseTarget) {
  const target = normalizeVerificationCaseTarget(input);
  if (!Number.isInteger(input.expected_version) || input.expected_version < 0)
    throw new RangeError("Invalid case version");
  return trx
    .updateTable("verification_cases")
    .where("id", "=", target.verification_id)
    .where("merchant_id", "=", target.merchant_id)
    .where("lease_token", "=", input.lease_token)
    .where("version", "=", input.expected_version)
    .where("lease_expires_at", ">", sql<Date>`statement_timestamp()`);
}

export async function releaseVerificationCase(
  trx: DatabaseTransaction,
  input: VerificationCaseLeaseTarget,
) {
  await lockVerificationCaseById(trx, input);
  const row = await heldVerificationCase(trx, input)
    .set({ lease_token: null, lease_expires_at: null })
    .returning("id")
    .executeTakeFirst();
  return row !== undefined;
}
