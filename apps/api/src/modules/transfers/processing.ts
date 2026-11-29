import type { DatabaseTransaction, PotTransfer } from "@atlas/db";

/** Queue scope of a transfer; pot_id is its source pot, otherwise its destination pot. */
export interface TransferJobTarget {
  merchant_id: string;
  pot_id: string;
  pot_transfer_id: string;
}

export type EnqueueTransferProcessing = (
  trx: DatabaseTransaction,
  target: TransferJobTarget,
) => Promise<void>;

export function transferJobTarget(transfer: PotTransfer): TransferJobTarget {
  const potId = transfer.source_pot_id ?? transfer.destination_pot_id;
  if (potId === null) throw new Error("A transfer always has a pot endpoint");

  return {
    merchant_id: transfer.merchant_id,
    pot_id: potId,
    pot_transfer_id: transfer.id,
  };
}
