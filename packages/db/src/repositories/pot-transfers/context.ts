import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockMerchantById } from "../merchants/queries.js";
import type { Merchant } from "../merchants/types.js";
import { lockPotById } from "../pots/queries.js";
import type { Pot } from "../pots/types.js";
import { lockWalletById } from "../wallets/queries.js";
import type { Wallet } from "../wallets/types.js";
import { PotTransferError } from "./errors.js";
import { findPotTransferById, lockPotTransferById } from "./queries.js";
import type { PotTransfer, PotTransferTarget } from "./types.js";

export interface TransferPots {
  source: Pot | null;
  destination: Pot | null;
}

/** Lock pots of one wallet in id order: the order used by every money path. */
export async function lockTransferPots(
  trx: Transaction<Database>,
  merchantId: string,
  route: { source_pot_id: string | null; destination_pot_id: string | null },
): Promise<TransferPots> {
  const ids = [route.source_pot_id, route.destination_pot_id]
    .filter((id): id is string => id !== null)
    .sort();
  const locked = new Map<string, Pot>();

  for (const id of ids) {
    const pot = await lockPotById(trx, { merchant_id: merchantId, pot_id: id });
    if (!pot) throw new PotTransferError("pot_not_found");
    locked.set(id, pot);
  }

  return {
    source: route.source_pot_id === null ? null : (locked.get(route.source_pot_id) ?? null),
    destination:
      route.destination_pot_id === null ? null : (locked.get(route.destination_pot_id) ?? null),
  };
}

export function potIsTransferable(pot: Pot): boolean {
  return (
    pot.status === "active" &&
    pot.provider_pot_reference !== null &&
    pot.opening_started_at !== null
  );
}

export interface LockedTransferContext extends TransferPots {
  merchant: Merchant;
  wallet: Wallet;
  transfer: PotTransfer & { reservation_transaction_id: string };
}

/** Lock order: merchant, wallet, pots by id, then the transfer. */
export async function lockTransferContext(
  trx: Transaction<Database>,
  target: PotTransferTarget,
): Promise<LockedTransferContext> {
  const merchant = await lockMerchantById(trx, target.merchant_id);
  if (!merchant) throw new PotTransferError("merchant_not_found");

  const preview = await findPotTransferById(trx, target);
  if (!preview) throw new PotTransferError("pot_transfer_not_found");

  const wallet = await lockWalletById(trx, {
    merchant_id: target.merchant_id,
    wallet_id: preview.wallet_id,
    currency: preview.currency,
  });

  if (!wallet) throw new PotTransferError("account_configuration");

  const pots = await lockTransferPots(trx, target.merchant_id, preview);

  const transfer = await lockPotTransferById(trx, target);
  if (!transfer) throw new PotTransferError("pot_transfer_not_found");

  const reservationId = transfer.reservation_transaction_id;
  if (reservationId === null) {
    throw new PotTransferError("account_configuration");
  }

  return {
    merchant,
    wallet,
    ...pots,
    transfer: { ...transfer, reservation_transaction_id: reservationId },
  };
}
