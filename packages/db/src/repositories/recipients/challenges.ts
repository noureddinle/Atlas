import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { billingAuditContext, billingUuid } from "../shared/billing.js";
import { recipientColumns } from "./columns.js";
import { revokeOpenRecipientChallenges } from "./commands.js";
import { RecipientError } from "./errors.js";
import { lockRecipientById } from "./queries.js";
import type {
  ConfirmRecipientInput,
  IssueRecipientChallengeInput,
  RecipientChallenge,
  RecipientCommandResult,
} from "./types.js";
import { assertTokenHash, normalizeRecipientTarget } from "./validation.js";

/**
 * Issues a single-use approval bound to the merchant, recipient, confirming
 * user and the recipient's current details. Only the token hash is stored.
 */
export async function issueRecipientConfirmationChallenge(
  trx: Transaction<Database>,
  input: IssueRecipientChallengeInput,
): Promise<RecipientChallenge> {
  const target = normalizeRecipientTarget(input);
  const audit = billingAuditContext(input);
  const userId = billingUuid(input.user_id);
  assertTokenHash(input.token_hash);

  if (
    !Number.isSafeInteger(input.ttl_seconds) ||
    input.ttl_seconds < 60 ||
    input.ttl_seconds > 3_600
  ) {
    throw new RangeError("Recipient challenge lifetime must be 60-3600 seconds");
  }

  const recipient = await lockRecipientById(trx, target);

  if (!recipient) throw new RecipientError("recipient_not_found");
  if (recipient.recipient_status !== "pending_confirmation") {
    throw new RecipientError("recipient_not_pending");
  }

  // One open challenge per recipient and user: a new request supersedes the old.
  await revokeOpenRecipientChallenges(trx, { ...target, user_id: userId });

  const challenge = await trx
    .insertInto("recipient_confirmation_challenges")
    .values((eb) => ({
      merchant_id: target.merchant_id,
      recipient_id: target.recipient_id,
      user_id: userId,
      token_hash: input.token_hash,
      recipient_hash: eb
        .selectFrom("recipients")
        .select(sql<Buffer>`public.recipient_confirmation_hash(recipients)`.as("hash"))
        .where("recipients.id", "=", target.recipient_id)
        .where("recipients.merchant_id", "=", target.merchant_id),
      expires_at: sql<Date>`clock_timestamp() + make_interval(secs => ${input.ttl_seconds})`,
    }))
    .returning(["id", "recipient_id", "expires_at"])
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: target.merchant_id,
    actor: audit.actor,
    action: "recipient.confirmation_requested",
    target: { kind: "recipient", id: target.recipient_id },
    metadata: audit.metadata,
  });

  return challenge;
}

/**
 * Consumes the challenge and activates the recipient in one transaction. The
 * database records the confirming user and its own confirmation timestamp.
 */
export async function confirmRecipient(
  trx: Transaction<Database>,
  input: ConfirmRecipientInput,
): Promise<RecipientCommandResult> {
  const target = normalizeRecipientTarget(input);
  const audit = billingAuditContext(input);
  const userId = billingUuid(input.user_id);
  assertTokenHash(input.token_hash);

  const recipient = await lockRecipientById(trx, target);
  if (!recipient) throw new RecipientError("recipient_not_found");

  const challenge = await trx
    .selectFrom("recipient_confirmation_challenges")
    .select([
      "id",
      "merchant_id",
      "recipient_id",
      "user_id",
      "consumed_at",
      "revoked_at",
      sql<boolean>`expires_at > clock_timestamp()`.as("unexpired"),
    ])
    .where("token_hash", "=", input.token_hash)
    .forUpdate()
    .executeTakeFirst();

  if (
    !challenge ||
    challenge.merchant_id !== target.merchant_id ||
    challenge.recipient_id !== target.recipient_id ||
    challenge.user_id !== userId ||
    challenge.consumed_at !== null ||
    challenge.revoked_at !== null ||
    !challenge.unexpired
  ) {
    throw new RecipientError("challenge_invalid");
  }

  if (recipient.recipient_status === "disabled") {
    throw new RecipientError("recipient_disabled");
  }
  if (recipient.recipient_status !== "pending_confirmation") {
    throw new RecipientError("recipient_not_pending");
  }

  await trx
    .updateTable("recipient_confirmation_challenges")
    .set({ consumed_at: sql<Date>`clock_timestamp()` })
    .where("id", "=", challenge.id)
    .where("consumed_at", "is", null)
    .where("revoked_at", "is", null)
    .executeTakeFirstOrThrow();

  const confirmed = await trx
    .updateTable("recipients")
    .set({ recipient_confirmation_id: challenge.id })
    .where("merchant_id", "=", target.merchant_id)
    .where("id", "=", target.recipient_id)
    .where("recipient_confirmation_id", "is", null)
    .where("disabled_at", "is", null)
    .returning(recipientColumns)
    .executeTakeFirstOrThrow();

  // The superseded challenges of other users can no longer be used.
  await revokeOpenRecipientChallenges(trx, target);

  await appendAuditLog(trx, {
    merchant_id: target.merchant_id,
    actor: audit.actor,
    action: "recipient.confirmed",
    target: { kind: "recipient", id: target.recipient_id },
    metadata: audit.metadata,
  });

  return { recipient: confirmed, replayed: false };
}
