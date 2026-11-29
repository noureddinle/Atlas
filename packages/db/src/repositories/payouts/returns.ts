import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { postLedgerTransaction } from "../ledger/posting.js";
import { listWalletLedgerAccounts } from "../ledger-accounts/queries.js";
import { lockMerchantById } from "../merchants/queries.js";
import { lockPotById } from "../pots/queries.js";
import { findPaymentProviderSafeguardAccount } from "../safeguarding-accounts/queries.js";
import { lockWalletById } from "../wallets/queries.js";
import { PayoutError, PayoutOutcomeConflictError } from "./errors.js";
import { assertManagedPayout, assertPayoutResult, preparePayoutReturn } from "./lifecycle.js";
import { findPayoutById, findPayoutReturnByPayoutId, lockPayoutById } from "./queries.js";
import type { ConfirmPayoutReturnedInput, PayoutReturnCommandResult } from "./types.js";

// Authenticated bank results only. Commit through the caller's transaction.
// Principal is returned once; the paid payout and Atlas fee remain intact.
export async function confirmPayoutReturned(
  trx: Transaction<Database>,
  input: ConfirmPayoutReturnedInput,
): Promise<PayoutReturnCommandResult> {
  const command = preparePayoutReturn(input);

  // Match the SQL guard: merchant, wallet, source pot, then payout.
  if (!(await lockMerchantById(trx, command.merchant_id))) {
    throw new PayoutError("merchant_not_found");
  }
  const preview = await findPayoutById(trx, command);
  if (!preview) throw new PayoutError("payout_not_found");

  const scope = {
    merchant_id: command.merchant_id,
    wallet_id: preview.wallet_id,
    currency: preview.currency,
    payment_provider_id: command.payment_provider_id,
  };
  const wallet = await lockWalletById(trx, scope);
  if (!wallet || wallet.payment_provider_id !== command.payment_provider_id) {
    throw new PayoutError("account_configuration");
  }
  const sourcePot =
    preview.source_pot_id === null
      ? undefined
      : await lockPotById(trx, {
          merchant_id: command.merchant_id,
          pot_id: preview.source_pot_id,
        });
  if (
    preview.source_pot_id !== null &&
    (!sourcePot ||
      sourcePot.wallet_id !== wallet.id ||
      sourcePot.currency !== scope.currency ||
      sourcePot.payment_provider_id !== scope.payment_provider_id)
  ) {
    throw new PayoutError("account_configuration");
  }

  const payout = await lockPayoutById(trx, command);
  if (!payout) throw new PayoutError("payout_not_found");
  assertManagedPayout(payout);
  assertPayoutResult(payout, command);
  if (
    payout.status !== "paid" ||
    payout.paid_at === null ||
    payout.completion_transaction_id === null ||
    payout.provider_transfer_reference === null
  ) {
    throw new PayoutOutcomeConflictError();
  }

  const previous = await findPayoutReturnByPayoutId(trx, command);
  if (previous) {
    if (
      previous.provider_return_reference !== command.provider_return_reference ||
      previous.reason_code !== command.reason_code ||
      previous.returned_at.getTime() !== command.returned_at.getTime()
    ) {
      throw new PayoutOutcomeConflictError();
    }
    // Keep the recorded destination, even if the source pot has since closed.
    return { payout, payout_return: previous, replayed: true };
  }

  if (command.returned_at.getTime() < payout.paid_at.getTime()) {
    throw new PayoutOutcomeConflictError();
  }
  if (
    sourcePot &&
    sourcePot.status !== "active" &&
    sourcePot.status !== "closing" &&
    sourcePot.status !== "closed"
  ) {
    throw new PayoutError("account_configuration");
  }
  const creditedPot = sourcePot?.status === "active" ? sourcePot : null;
  const accounts = await listWalletLedgerAccounts(trx, scope);
  const destination = accounts.find((account) =>
    creditedPot === null
      ? account.type === "merchant_available"
      : account.id === creditedPot.ledger_account_id && account.type === "merchant_pot",
  );
  const safeguard = await findPaymentProviderSafeguardAccount(trx, scope);
  if (!destination || !safeguard) throw new PayoutError("account_configuration");

  // Actual bank outcomes remain recordable for frozen wallets/inactive providers.
  const posting = await postLedgerTransaction(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    type: "payout_returned",
    payout_id: payout.id,
    idempotency_key: `payout:${payout.id}:returned`,
    reason: "payout.returned",
    entries: [
      {
        account_id: safeguard.id,
        direction: "debit",
        amount_minor: payout.amount_minor,
        currency: payout.currency,
      },
      {
        account_id: destination.id,
        direction: "credit",
        amount_minor: payout.amount_minor,
        currency: payout.currency,
      },
    ],
    ...(command.request_id === undefined ? {} : { request_id: command.request_id }),
  });

  const inserted = await trx
    .insertInto("payout_returns")
    .values({
      payout_id: payout.id,
      merchant_id: command.merchant_id,
      wallet_id: payout.wallet_id,
      payment_provider_id: payout.payment_provider_id,
      currency: payout.currency,
      credited_pot_id: creditedPot?.id ?? null,
      amount_minor: payout.amount_minor,
      provider_return_reference: command.provider_return_reference,
      reason_code: command.reason_code,
      return_transaction_id: posting.transaction.id,
      returned_at: command.returned_at,
    })
    .onConflict((conflict) => conflict.doNothing())
    .returning("payout_id")
    .executeTakeFirst();
  // A bank reference already used by another payout rolls back this journal too.
  if (!inserted) throw new PayoutOutcomeConflictError();

  const payoutReturn = await findPayoutReturnByPayoutId(trx, command);
  if (!payoutReturn) throw new PayoutError("account_configuration");
  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "payout.returned",
    target: { kind: "payout", id: payout.id },
    metadata: {
      ...(command.request_id === undefined ? {} : { request_id: command.request_id }),
    },
  });
  return { payout, payout_return: payoutReturn, replayed: false };
}
