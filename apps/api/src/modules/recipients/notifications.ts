import type { DatabaseTransaction } from "@atlas/db";

/** Enqueues the owner notification in the transaction that adds the recipient. */
export type NotifyRecipientAdded = (
  trx: DatabaseTransaction,
  input: { merchant_id: string },
) => Promise<void>;
