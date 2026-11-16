import type { DatabaseClient, DatabaseTransaction } from "../../../client/types.js";
import { lockMerchantById } from "../../merchants/queries.js";
import { verificationCaseColumns } from "./columns.js";
import type {
  FindLatestVerificationCaseInput,
  VerificationCase,
  VerificationCaseScope,
  VerificationCaseTarget,
} from "./types.js";
import {
  normalizeLatestVerificationCaseInput,
  normalizeVerificationCaseTarget,
  toVerificationCase,
} from "./validation.js";

function scopedCases(db: DatabaseClient, scope: VerificationCaseScope) {
  return db
    .selectFrom("verification_cases")
    .select(verificationCaseColumns)
    .where("merchant_id", "=", scope.merchant_id);
}

export async function findVerificationCaseById(
  db: DatabaseClient,
  input: VerificationCaseTarget,
): Promise<VerificationCase | undefined> {
  const target = normalizeVerificationCaseTarget(input);

  const row = await scopedCases(db, target)
    .where("id", "=", target.verification_id)
    .executeTakeFirst();

  return toVerificationCase(row);
}

/** History lookup; obtaining a case does not establish KYB approval. */
export async function findLatestVerificationCase(
  db: DatabaseClient,
  input: FindLatestVerificationCaseInput,
): Promise<VerificationCase | undefined> {
  const scope = normalizeLatestVerificationCaseInput(input);

  let query = scopedCases(db, scope)
    .where("kind", "=", scope.kind)
    .where("provider_environment", "=", scope.provider_environment)
    .orderBy("sequence_number", "desc");
  query =
    scope.kind === "kyc"
      ? query.where(
          "subject_user_id",
          "=",
          scope.subject_user_id ?? "00000000-0000-0000-0000-000000000000",
        )
      : query.where("subject_user_id", "is", null);
  const row = await query.executeTakeFirst();

  return toVerificationCase(row);
}

/** Follow the existing merchant-first lock order. */
export async function lockVerificationCaseById(
  trx: DatabaseTransaction,
  input: VerificationCaseTarget,
): Promise<VerificationCase | undefined> {
  const target = normalizeVerificationCaseTarget(input);

  if (!(await lockMerchantById(trx, target.merchant_id))) {
    return undefined;
  }

  const row = await scopedCases(trx, target)
    .where("id", "=", target.verification_id)
    .forUpdate()
    .executeTakeFirst();

  return toVerificationCase(row);
}
