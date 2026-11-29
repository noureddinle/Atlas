import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { lockMerchantById } from "../merchants/queries.js";
import { billingAuditContext } from "../shared/billing.js";
import { recipientColumns } from "./columns.js";
import { RecipientError } from "./errors.js";
import { lockRecipientById } from "./queries.js";
import type {
  CreateRecipientInput,
  DisableRecipientInput,
  Recipient,
  RecipientCommandResult,
} from "./types.js";
import { normalizeCreateRecipient, normalizeRecipientTarget } from "./validation.js";

/** New recipients await an explicit owner or admin confirmation. */
export async function createRecipient(
  trx: Transaction<Database>,
  input: CreateRecipientInput,
): Promise<Recipient> {
  const values = normalizeCreateRecipient(input);
  const audit = billingAuditContext(input);

  if (!(await lockMerchantById(trx, values.merchant_id))) {
    throw new RecipientError("merchant_not_found");
  }

  const recipient = await trx
    .insertInto("recipients")
    .values({
      id: values.recipient_id,
      merchant_id: values.merchant_id,
      display_name: values.display_name,
      holder_name: values.holder_name,
      bank_name: values.bank_name,
      rib_encrypted: values.rib_encrypted,
      rib_last4: values.rib_last4,
    })
    .returning(recipientColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: recipient.merchant_id,
    actor: audit.actor,
    action: "recipient.created",
    target: { kind: "recipient", id: recipient.id },
    metadata: audit.metadata,
  });

  return recipient;
}

/** Revokes open confirmation challenges so they cannot be used later. */
export async function revokeOpenRecipientChallenges(
  trx: Transaction<Database>,
  target: { merchant_id: string; recipient_id: string; user_id?: string },
): Promise<void> {
  let query = trx
    .updateTable("recipient_confirmation_challenges")
    .set({ revoked_at: sql<Date>`clock_timestamp()` })
    .where("merchant_id", "=", target.merchant_id)
    .where("recipient_id", "=", target.recipient_id)
    .where("consumed_at", "is", null)
    .where("revoked_at", "is", null);

  if (target.user_id !== undefined) {
    query = query.where("user_id", "=", target.user_id);
  }

  await query.execute();
}

// Disabled recipients keep their history and payout references.
export async function disableRecipient(
  trx: Transaction<Database>,
  input: DisableRecipientInput,
): Promise<RecipientCommandResult> {
  const target = normalizeRecipientTarget(input);
  const audit = billingAuditContext(input);
  const current = await lockRecipientById(trx, target);

  if (!current) throw new RecipientError("recipient_not_found");
  if (current.recipient_status === "disabled") {
    return { recipient: current, replayed: true };
  }

  await revokeOpenRecipientChallenges(trx, target);

  const recipient = await trx
    .updateTable("recipients")
    .set({ disabled_at: sql<Date>`clock_timestamp()` })
    .where("merchant_id", "=", target.merchant_id)
    .where("id", "=", target.recipient_id)
    .where("disabled_at", "is", null)
    .returning(recipientColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: recipient.merchant_id,
    actor: audit.actor,
    action: "recipient.disabled",
    target: { kind: "recipient", id: recipient.id },
    metadata: audit.metadata,
  });

  return { recipient, replayed: false };
}
