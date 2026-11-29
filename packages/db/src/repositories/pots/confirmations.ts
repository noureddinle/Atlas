import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { normalizeLedgerActor } from "../ledger/validation.js";
import { lockMerchantById } from "../merchants/queries.js";
import { billingUuid } from "../shared/billing.js";
import { lockWalletById } from "../wallets/queries.js";
import { potColumns } from "./columns.js";
import { PotError, PotOutcomeConflictError } from "./errors.js";
import {
  assertPotOpeningResult,
  preparePaymentProviderPotOpeningResult,
  preparePotOpeningSubmission,
} from "./lifecycle.js";
import { findPotById, lockPotById } from "./queries.js";
import type {
  ConfirmPotOpeningFailedInput,
  ConfirmPotOpeningSucceededInput,
  PotCommandResult,
  PotOpeningInput,
  PotTarget,
} from "./types.js";
import { normalizePotTarget } from "./validation.js";

async function lockPotOpeningOutcome(trx: Transaction<Database>, target: PotTarget) {
  if (!(await lockMerchantById(trx, target.merchant_id))) {
    throw new PotError("merchant_not_found");
  }

  const preview = await findPotById(trx, target);
  if (!preview) throw new PotError("pot_not_found");

  const wallet = await lockWalletById(trx, {
    merchant_id: target.merchant_id,
    wallet_id: preview.wallet_id,
    currency: preview.currency,
  });

  if (!wallet) throw new PotError("account_configuration");

  const pot = await lockPotById(trx, target);
  if (!pot) throw new PotError("pot_not_found");

  return pot;
}

export async function confirmPotOpeningSucceeded(
  trx: Transaction<Database>,
  input: ConfirmPotOpeningSucceededInput,
): Promise<PotCommandResult> {
  const command = preparePotOpeningSubmission(input);
  const ribLast4 = input.rib_last4;

  if (typeof ribLast4 !== "string" || !/^[0-9]{4}$/.test(ribLast4)) {
    throw new RangeError("Pot account identifier suffix must contain four digits");
  }

  const current = await lockPotOpeningOutcome(trx, command);

  assertPotOpeningResult(current, command);

  if (current.opening_started_at === null) {
    throw new PotError("not_confirmable");
  }
  if (current.status === "active") {
    if (current.rib_last4 !== null && current.rib_last4 !== ribLast4) {
      throw new PotOutcomeConflictError();
    }
    return { pot: current, replayed: true };
  }
  if (current.status === "failed") {
    throw new PotOutcomeConflictError();
  }
  if (current.status !== "opening") {
    throw new PotError("not_confirmable");
  }

  const pot = await trx
    .updateTable("pots")
    .set({
      status: "active",
      provider_pot_reference: command.provider_pot_reference,
      rib_last4: ribLast4,
    })
    .where("id", "=", current.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("status", "=", "opening")
    .where("opening_started_at", "is not", null)
    .returning(potColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "pot.activated",
    target: { kind: "pot", id: pot.id },
    metadata: command.request_id === undefined ? {} : { request_id: command.request_id },
  });

  return { pot, replayed: false };
}

// Call only for a definitive partner failure. Uncertain results stay opening.
export async function confirmPotOpeningFailed(
  trx: Transaction<Database>,
  input: ConfirmPotOpeningFailedInput,
): Promise<PotCommandResult> {
  const command = preparePaymentProviderPotOpeningResult(input);
  const current = await lockPotOpeningOutcome(trx, command);

  assertPotOpeningResult(current, command);

  if (current.opening_started_at === null) {
    throw new PotError("not_confirmable");
  }
  if (current.status === "failed") {
    return { pot: current, replayed: true };
  }
  if (current.status === "active") {
    throw new PotOutcomeConflictError();
  }
  if (current.status !== "opening") {
    throw new PotError("not_confirmable");
  }

  const pot = await trx
    .updateTable("pots")
    .set({
      status: "failed",
      provider_pot_reference: command.provider_pot_reference,
    })
    .where("id", "=", current.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("status", "=", "opening")
    .where("opening_started_at", "is not", null)
    .returning(potColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "pot.failed",
    target: { kind: "pot", id: pot.id },
    metadata: command.request_id === undefined ? {} : { request_id: command.request_id },
  });

  return { pot, replayed: false };
}

export async function rejectPotOpeningBeforeDispatch(
  trx: Transaction<Database>,
  input: PotOpeningInput,
): Promise<PotCommandResult> {
  const target = normalizePotTarget(input);
  const actor = normalizeLedgerActor(input.actor);
  const requestId = input.request_id === undefined ? undefined : billingUuid(input.request_id);
  const current = await lockPotOpeningOutcome(trx, target);

  if (current.opening_started_at !== null || current.provider_pot_reference !== null) {
    throw new PotError("not_confirmable");
  }

  if (current.status === "failed") {
    return { pot: current, replayed: true };
  }
  if (current.status !== "opening") {
    throw new PotError("not_confirmable");
  }

  const pot = await trx
    .updateTable("pots")
    .set({ status: "failed" })
    .where("id", "=", current.id)
    .where("merchant_id", "=", target.merchant_id)
    .where("status", "=", "opening")
    .where("opening_started_at", "is", null)
    .where("provider_pot_reference", "is", null)
    .returning(potColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: target.merchant_id,
    actor,
    action: "pot.failed",
    target: { kind: "pot", id: pot.id },
    metadata: requestId === undefined ? {} : { request_id: requestId },
  });

  return { pot, replayed: false };
}
