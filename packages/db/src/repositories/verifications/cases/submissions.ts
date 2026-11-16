import { sql } from "kysely";
import type { DatabaseTransaction } from "../../../client/types.js";
import { assertValidDate } from "../../shared/validation.js";
import { heldVerificationCase } from "./dispatch.js";
import { lockVerificationCaseById } from "./queries.js";
import type { VerificationCaseLeaseTarget } from "./types.js";

export async function recordVerificationCaseLink(
  trx: DatabaseTransaction,
  input: VerificationCaseLeaseTarget & {
    hosted_url_encrypted: string;
    hosted_url_expires_at: Date;
    link_request_id?: string;
  },
) {
  assertValidDate(input.hosted_url_expires_at, "Hosted link expiry");
  if (!input.hosted_url_encrypted || Buffer.byteLength(input.hosted_url_encrypted) > 524288)
    throw new RangeError("Invalid hosted link ciphertext");
  await lockVerificationCaseById(trx, input);
  let query = heldVerificationCase(trx, input)
    .set({
      submitted_at: sql<Date>`coalesce(submitted_at, statement_timestamp())`,
      hosted_url_encrypted: input.hosted_url_encrypted,
      hosted_url_expires_at: input.hosted_url_expires_at,
      status: "pending",
      lease_token: null,
      lease_expires_at: null,
      ...(input.link_request_id ? { link_completed_request_id: input.link_request_id } : {}),
    })
    .where("status", "in", ["pending", "in_review", "completed", "rejected"]);
  if (input.link_request_id) query = query.where("link_request_id", "=", input.link_request_id);
  const row = await query.returning("id").executeTakeFirst();
  return row !== undefined;
}

export async function requestVerificationCaseLink(
  trx: DatabaseTransaction,
  input: { merchant_id: string; verification_id: string; request_id: string },
) {
  await lockVerificationCaseById(trx, input);
  return trx
    .updateTable("verification_cases")
    .set({
      link_request_id: input.request_id,
      status: "pending",
      hosted_url_encrypted: null,
      hosted_url_expires_at: null,
    })
    .where("merchant_id", "=", input.merchant_id)
    .where("id", "=", input.verification_id)
    .where((eb) =>
      eb.or([
        eb("lease_token", "is", null),
        eb("lease_expires_at", "<=", sql<Date>`statement_timestamp()`),
      ]),
    )
    .where((eb) =>
      eb.or([
        eb("link_request_id", "is", null),
        eb("link_request_id", "=", eb.ref("link_completed_request_id")),
      ]),
    )
    .returning("id")
    .executeTakeFirst();
}

/** Private read: callers must authorize the case and its personal subject first. */
export async function findVerificationCaseLink(
  trx: DatabaseTransaction,
  input: VerificationCaseLeaseTarget | { merchant_id: string; verification_id: string },
) {
  return trx
    .selectFrom("verification_cases")
    .select(["hosted_url_encrypted", "hosted_url_expires_at"])
    .where("merchant_id", "=", input.merchant_id)
    .where("id", "=", input.verification_id)
    .where("hosted_url_expires_at", ">", sql<Date>`statement_timestamp()`)
    .where("status", "in", ["pending", "in_review"])
    .executeTakeFirst();
}
