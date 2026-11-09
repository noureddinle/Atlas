import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { postLedgerTransaction } from "../ledger/posting.js";
import { listWalletLedgerAccounts } from "../ledger-accounts/queries.js";
import { lockMerchantById } from "../merchants/queries.js";
import { lockPaymentById } from "../payments/queries.js";
import type { Payment } from "../payments/types.js";
import { findPaymentProviderReceivableAccount } from "../receivable-accounts/queries.js";
import { findPaymentProviderSafeguardAccount } from "../safeguarding-accounts/queries.js";
import { lockWalletById } from "../wallets/queries.js";
import { settlementColumns } from "./columns.js";
import { SettlementConflictError, SettlementError } from "./errors.js";
import { findSettlementById, listSettlementLines } from "./queries.js";
import type { RecordConfirmedSettlementInput, SettlementCommandResult } from "./types.js";
import { prepareConfirmedSettlement } from "./validation.js";

// Authenticated normalized payment provider reports only. No gateway calls or raw report
// storage. Propagate failures so header, lines, journals and audits roll back.
export async function recordConfirmedSettlement(
  trx: Transaction<Database>,
  input: RecordConfirmedSettlementInput,
): Promise<SettlementCommandResult> {
  const intent = prepareConfirmedSettlement(input);
  if (!(await lockMerchantById(trx, intent.merchant_id)))
    throw new SettlementError("merchant_not_found");
  const previous = await trx
    .selectFrom("settlements")
    .select(["id", "request_hash"])
    .where("merchant_id", "=", intent.merchant_id)
    .where("payment_provider_id", "=", intent.payment_provider_id)
    .where("mode", "=", intent.mode)
    .where("provider_reference", "=", intent.provider_reference)
    .executeTakeFirst();
  if (previous) {
    if (previous.request_hash !== intent.request_hash) throw new SettlementConflictError();
    const target = { ...intent, settlement_id: previous.id };
    const settlement = await findSettlementById(trx, target);
    if (!settlement) throw new SettlementConflictError();
    return { settlement, lines: await listSettlementLines(trx, target), replayed: true };
  }
  const payments: Payment[] = [];
  for (const line of intent.lines) {
    const payment = await lockPaymentById(trx, { ...intent, payment_id: line.payment_id });
    if (
      !payment ||
      payment.status !== "succeeded" ||
      payment.capture_transaction_id === null ||
      payment.wallet_id === null ||
      payment.merchant_payment_provider_account_id === null ||
      payment.amount_refunded_minor !== 0n ||
      payment.payment_provider_id !== intent.payment_provider_id ||
      payment.currency !== intent.currency ||
      payment.provider_transaction_reference !== line.provider_transaction_reference ||
      payment.amount_minor !== line.amount_minor
    )
      throw new SettlementError("payment_not_eligible");
    if (
      await trx
        .selectFrom("settlement_lines")
        .select("id")
        .where("payment_id", "=", payment.id)
        .executeTakeFirst()
    )
      throw new SettlementError("payment_already_settled");
    payments.push(payment);
  }
  const first = payments[0];
  if (
    !first ||
    first.wallet_id === null ||
    first.merchant_payment_provider_account_id === null ||
    payments.some(
      (payment) =>
        payment.wallet_id !== first.wallet_id ||
        payment.merchant_payment_provider_account_id !== first.merchant_payment_provider_account_id,
    )
  )
    throw new SettlementError("payment_not_eligible");
  const scope = { ...intent, wallet_id: first.wallet_id };
  const wallet = await lockWalletById(trx, scope);
  if (!wallet || wallet.payment_provider_id !== intent.payment_provider_id)
    throw new SettlementError("account_configuration");
  const accounts = await listWalletLedgerAccounts(trx, scope);
  const pending = accounts.find((account) => account.type === "merchant_pending");
  const available = accounts.find((account) => account.type === "merchant_available");
  const receivable = await findPaymentProviderReceivableAccount(trx, scope);
  const safeguard = await findPaymentProviderSafeguardAccount(trx, scope);
  if (!pending || !available || !receivable || !safeguard)
    throw new SettlementError("account_configuration");
  const settlement = await trx
    .insertInto("settlements")
    .values({
      merchant_id: intent.merchant_id,
      payment_provider_id: intent.payment_provider_id,
      mode: intent.mode,
      wallet_id: wallet.id,
      merchant_payment_provider_account_id: first.merchant_payment_provider_account_id,
      provider_reference: intent.provider_reference,
      confirmation_source: intent.confirmation_source,
      request_hash: intent.request_hash,
      period_start: intent.period_start,
      period_end: intent.period_end,
      gross_minor: intent.gross_minor,
      fees_minor: intent.fees_minor,
      net_minor: intent.net_minor,
      currency: intent.currency,
      settled_at: intent.settled_at,
    })
    .returning(settlementColumns)
    .executeTakeFirstOrThrow();
  for (const line of intent.lines) {
    const net = line.amount_minor - line.fee_minor;
    const posting = await postLedgerTransaction(trx, {
      ...intent,
      type: "payment_settled",
      payment_id: line.payment_id,
      idempotency_key: `payment:${line.payment_id}:settled`,
      reason: "settlement.confirmed",
      entries: [
        {
          account_id: pending.id,
          direction: "debit",
          amount_minor: line.amount_minor,
          currency: intent.currency,
        },
        {
          account_id: available.id,
          direction: "credit",
          amount_minor: net,
          currency: intent.currency,
        },
        {
          account_id: receivable.id,
          direction: "credit",
          amount_minor: line.amount_minor,
          currency: intent.currency,
        },
        {
          account_id: safeguard.id,
          direction: "debit",
          amount_minor: net,
          currency: intent.currency,
        },
      ],
    });
    await trx
      .insertInto("settlement_lines")
      .values({
        settlement_id: settlement.id,
        payment_id: line.payment_id,
        provider_transaction_reference: line.provider_transaction_reference,
        amount_minor: line.amount_minor,
        fee_minor: line.fee_minor,
        matched: true,
        posting_transaction_id: posting.transaction.id,
      })
      .execute();
  }
  await appendAuditLog(trx, {
    merchant_id: intent.merchant_id,
    actor: intent.actor,
    action: "settlement.confirmed",
    target: { kind: "settlement", id: settlement.id },
    metadata: {
      mode: intent.mode,
      affected_count: BigInt(intent.lines.length),
      ...(intent.request_id === undefined ? {} : { request_id: intent.request_id }),
    },
  });
  return {
    settlement,
    lines: await listSettlementLines(trx, { ...intent, settlement_id: settlement.id }),
    replayed: false,
  };
}
