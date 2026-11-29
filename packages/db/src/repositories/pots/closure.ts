import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { normalizeLedgerActor } from "../ledger/validation.js";
import { lockMerchantById } from "../merchants/queries.js";
import { assertPaymentProviderId } from "../payment-providers/validation.js";
import { billingUuid } from "../shared/billing.js";
import { assertPrintableKey } from "../shared/validation.js";
import { lockWalletById } from "../wallets/queries.js";
import { potColumns } from "./columns.js";
import { assertPotSettled } from "./commands.js";
import { PotError, PotOutcomeConflictError } from "./errors.js";
import { findPotById, lockPotById } from "./queries.js";
import type {
  PaymentProviderPotClosureResultInput,
  Pot,
  PotClosureClaim,
  PotClosureInput,
  PotCommandResult,
} from "./types.js";
import { normalizePotTarget } from "./validation.js";

function potClosureProviderIdempotencyKey(pot: Pot): string {
  const key = `software:pot:${pot.id}:closing`;
  // Closures already in flight retain the key sent before attempt IDs existed.
  return pot.closure_attempt_id === null ? key : `${key}:${pot.closure_attempt_id}`;
}

function prepareClosureInput(input: PotClosureInput) {
  const requestId = input.request_id === undefined ? undefined : billingUuid(input.request_id);

  return {
    ...normalizePotTarget(input),
    actor: normalizeLedgerActor(input.actor),
    ...(requestId === undefined ? {} : { request_id: requestId }),
  };
}

/** Lock order: merchant, wallet, pot. */
async function lockClosingPot(
  trx: Transaction<Database>,
  target: { merchant_id: string; pot_id: string },
): Promise<Pot> {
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

function withReference(pot: Pot): Pot & { provider_pot_reference: string } {
  const reference = pot.provider_pot_reference;
  if (reference === null) throw new PotError("account_configuration");
  return { ...pot, provider_pot_reference: reference };
}

// Commit the claim before provider I/O; later attempts recover the same request.
export async function claimPotForClosing(
  trx: Transaction<Database>,
  input: PotClosureInput,
): Promise<PotClosureClaim> {
  const command = prepareClosureInput(input);
  const current = await lockClosingPot(trx, command);
  const providerKey = potClosureProviderIdempotencyKey(current);

  if (current.status !== "closing") throw new PotError("not_closing");

  if (current.closing_started_at !== null) {
    return {
      pot: withReference(current),
      claimed: false,
      provider_idempotency_key: providerKey,
    };
  }

  await assertPotSettled(trx, current);

  const pot = await trx
    .updateTable("pots")
    .set({ closing_started_at: sql<Date>`statement_timestamp()` })
    .where("id", "=", current.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("status", "=", "closing")
    .where("closing_started_at", "is", null)
    .returning(potColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "pot.closure_submitted",
    target: { kind: "pot", id: pot.id },
    metadata: command.request_id === undefined ? {} : { request_id: command.request_id },
  });

  return {
    pot: withReference(pot),
    claimed: true,
    provider_idempotency_key: providerKey,
  };
}

function prepareClosureResult(input: PaymentProviderPotClosureResultInput) {
  assertPaymentProviderId(input.payment_provider_id);
  assertPrintableKey(input.provider_pot_reference, "Pot provider reference");

  return {
    ...prepareClosureInput(input),
    payment_provider_id: input.payment_provider_id,
    provider_pot_reference: input.provider_pot_reference,
    closure_attempt_id:
      input.closure_attempt_id === null ? null : billingUuid(input.closure_attempt_id),
  };
}

function assertClosureResult(pot: Pot, input: ReturnType<typeof prepareClosureResult>): void {
  if (
    pot.payment_provider_id !== input.payment_provider_id ||
    pot.provider_pot_reference !== input.provider_pot_reference ||
    pot.closure_attempt_id !== input.closure_attempt_id
  ) {
    throw new PotOutcomeConflictError();
  }
}

/** Record a provider-confirmed closure of the claimed request. */
export async function confirmPotClosed(
  trx: Transaction<Database>,
  input: PaymentProviderPotClosureResultInput,
): Promise<PotCommandResult> {
  const command = prepareClosureResult(input);
  const current = await lockClosingPot(trx, command);

  assertClosureResult(current, command);

  if (current.status === "closed") return { pot: current, replayed: true };
  if (current.status !== "closing" || current.closing_started_at === null) {
    throw new PotError("not_closing");
  }

  const pot = await trx
    .updateTable("pots")
    .set({ status: "closed" })
    .where("id", "=", current.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("status", "=", "closing")
    .returning(potColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "pot.closed",
    target: { kind: "pot", id: pot.id },
    metadata: command.request_id === undefined ? {} : { request_id: command.request_id },
  });

  return { pot, replayed: false };
}

/** A definitive partner refusal returns the pot to active; uncertainty never does. */
export async function confirmPotClosureRefused(
  trx: Transaction<Database>,
  input: PaymentProviderPotClosureResultInput,
): Promise<PotCommandResult> {
  const command = prepareClosureResult(input);
  const current = await lockClosingPot(trx, command);

  assertClosureResult(current, command);

  if (current.status === "closed") throw new PotOutcomeConflictError();
  if (current.status !== "closing" || current.closing_started_at === null) {
    throw new PotError("not_closing");
  }

  const pot = await trx
    .updateTable("pots")
    .set({ status: "active", closing_started_at: null })
    .where("id", "=", current.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("status", "=", "closing")
    .returning(potColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "pot.closure_refused",
    target: { kind: "pot", id: pot.id },
    metadata: command.request_id === undefined ? {} : { request_id: command.request_id },
  });

  return { pot, replayed: false };
}
