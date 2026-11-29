import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockMerchantById } from "../merchants/queries.js";
import { recipientColumns } from "./columns.js";
import type {
  ListRecipientsInput,
  Recipient,
  RecipientCredentials,
  RecipientPage,
  RecipientTarget,
} from "./types.js";
import { normalizeListRecipients, normalizeRecipientTarget } from "./validation.js";

function recipientById(db: Kysely<Database>, input: RecipientTarget) {
  const target = normalizeRecipientTarget(input);

  return db
    .selectFrom("recipients")
    .select(recipientColumns)
    .where("merchant_id", "=", target.merchant_id)
    .where("id", "=", target.recipient_id);
}

export function findRecipientById(
  db: Kysely<Database>,
  input: RecipientTarget,
): Promise<Recipient | undefined> {
  return recipientById(db, input).executeTakeFirst();
}

/** Ciphertext stays out of ordinary reads; callers decrypt with the bound context. */
export function findRecipientCredentialsById(
  db: Kysely<Database>,
  input: RecipientTarget,
): Promise<RecipientCredentials | undefined> {
  return recipientById(db, input).select("rib_encrypted").executeTakeFirst();
}

/** Lock order: merchant, then recipient. */
export async function lockRecipientById(
  trx: Transaction<Database>,
  input: RecipientTarget,
): Promise<Recipient | undefined> {
  const target = normalizeRecipientTarget(input);
  if (!(await lockMerchantById(trx, target.merchant_id))) return undefined;
  return recipientById(trx, target).forUpdate().executeTakeFirst();
}

export async function listRecipients(
  db: Kysely<Database>,
  input: ListRecipientsInput,
): Promise<RecipientPage> {
  const scope = normalizeListRecipients(input);

  let query = db
    .selectFrom("recipients")
    .select(recipientColumns)
    .where("merchant_id", "=", scope.merchant_id)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(scope.limit + 1);

  if (scope.status !== undefined) {
    query = query.where("recipient_status", "=", scope.status);
  }

  if (scope.after_recipient_id !== undefined) {
    query = query.where(sql<boolean>`
      (recipients.created_at, recipients.id) < (
        SELECT cursor.created_at, cursor.id FROM public.recipients AS cursor
        WHERE cursor.id = ${scope.after_recipient_id}::uuid
          AND cursor.merchant_id = ${scope.merchant_id}::uuid
      )
    `);
  }

  const rows = await query.execute();
  const items = rows.slice(0, scope.limit);

  return {
    items,
    next_cursor: rows.length > scope.limit ? (items.at(-1)?.id ?? null) : null,
  };
}
