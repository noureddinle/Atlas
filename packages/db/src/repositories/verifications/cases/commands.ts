import type { DatabaseTransaction } from "../../../client/types.js";
import { lockMerchantById } from "../../merchants/queries.js";
import { verificationCaseColumns } from "./columns.js";
import { VerificationCaseConflictError } from "./errors.js";
import { findVerificationCaseById } from "./queries.js";
import type { CreateVerificationCaseInput, VerificationCase } from "./types.js";
import { normalizeCreateVerificationCaseInput, toVerificationCase } from "./validation.js";

/** The service authorizes the caller before entering this operation. */
export async function createVerificationCase(
  trx: DatabaseTransaction,
  input: CreateVerificationCaseInput,
): Promise<VerificationCase | undefined> {
  const value = normalizeCreateVerificationCaseInput(input);

  if (!(await lockMerchantById(trx, value.merchant_id))) {
    return undefined;
  }

  const created = await trx
    .insertInto("verification_cases")
    .values({
      id: value.verification_id,
      merchant_id: value.merchant_id,
      kind: value.kind,
      provider_code: value.provider_code,
      provider_environment: value.provider_environment,
      subject_user_id: value.subject_user_id ?? null,
      status: "pending",
    })
    .onConflict((conflict) => conflict.columns(["id"]).doNothing())
    .returning(verificationCaseColumns)
    .executeTakeFirst();

  if (created) {
    return toVerificationCase(created);
  }

  const existing = await findVerificationCaseById(trx, value);

  if (
    !existing ||
    existing.kind !== value.kind ||
    existing.provider_code !== value.provider_code ||
    existing.provider_environment !== value.provider_environment ||
    existing.subject_user_id !== (value.subject_user_id ?? null)
  ) {
    throw new VerificationCaseConflictError();
  }

  return existing;
}
