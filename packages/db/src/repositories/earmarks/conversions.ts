import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockMerchantById } from "../merchants/queries.js";
import { potTransferColumns } from "../pot-transfers/columns.js";
import { PotTransferError, PotTransferIdempotencyConflictError } from "../pot-transfers/errors.js";
import { requestPotTransfer } from "../pot-transfers/requests.js";
import { potTransferIdempotencyKey } from "../pot-transfers/validation.js";
import { billingAuditContext, billingUuid } from "../shared/billing.js";
import { EarmarkError } from "./errors.js";
import { findEarmarkById } from "./queries.js";
import type { ConvertEarmarkToPotInput, ConvertEarmarkToPotResult } from "./types.js";
import { normalizeEarmarkTarget } from "./validation.js";

export async function convertEarmarkToPot(
  trx: Transaction<Database>,
  input: ConvertEarmarkToPotInput,
): Promise<ConvertEarmarkToPotResult> {
  const target = normalizeEarmarkTarget(input);
  const potId = billingUuid(input.pot_id);
  const storedKey = potTransferIdempotencyKey(target, input.idempotency_key);
  billingAuditContext(input);

  if (!(await lockMerchantById(trx, target.merchant_id))) {
    throw new EarmarkError("merchant_not_found");
  }

  const previous = await trx
    .selectFrom("pot_transfers")
    .select(potTransferColumns)
    .where("merchant_id", "=", target.merchant_id)
    .where("idempotency_key", "=", storedKey)
    .executeTakeFirst();

  if (
    previous &&
    (previous.destination_pot_id !== potId ||
      previous.source_pot_id !== null ||
      previous.source_earmark_id !== target.earmark_id)
  ) {
    throw new PotTransferIdempotencyConflictError();
  }

  const current = await findEarmarkById(trx, target);
  if (!current) throw new EarmarkError("earmark_not_found");

  if (!previous) {
    if (current.archived_at !== null) {
      throw new EarmarkError("earmark_archived");
    }

    if (current.amount_minor === 0n) {
      throw new PotTransferError("source_earmark_not_eligible");
    }
  }

  // An earmark is a soft allocation of its Main account; conversion moves it to a pot.
  const result = await requestPotTransfer(trx, {
    merchant_id: target.merchant_id,
    source_account_id: current.wallet_id,
    destination_account_id: potId,
    source_earmark_id: target.earmark_id,
    amount_minor: previous?.amount_minor ?? current.amount_minor,
    idempotency_key: input.idempotency_key,
    actor: input.actor,
    ...(input.request_id === undefined ? {} : { request_id: input.request_id }),
  });

  const earmark = await findEarmarkById(trx, target);
  if (!earmark) throw new EarmarkError("earmark_not_found");

  return {
    earmark,
    transfer: result.transfer,
    replayed: result.replayed,
  };
}
