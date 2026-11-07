import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { lockEligibleBankAccountForPayout } from "../bank-accounts/eligibility.js";
import { lockActiveMerchantAcquirerAccount } from "../merchant-acquirer-accounts/queries.js";
import { findPartnerSafeguardBalance } from "../safeguarding-accounts/queries.js";
import { findLatestMerchantVerification } from "../verifications/queries.js";
import { findWalletTierLimits } from "../wallets/limits.js";
import { lockWalletById } from "../wallets/queries.js";
import { payoutColumns } from "./columns.js";
import { PayoutError } from "./errors.js";
import {
  assertManagedPayout,
  assertPayoutPartner,
  payoutProviderIdempotencyKey,
  preparePayoutProcessing,
  preparePayoutSubmission,
} from "./lifecycle.js";
import { lockPayoutById } from "./queries.js";
import type {
  PayoutCommandResult,
  PayoutProcessingInput,
  PayoutProcessingResult,
  RecordPayoutSubmissionInput,
} from "./types.js";

const tierRank = { level_1: 1, level_2: 2, level_3: 3 } as const;

// Commit the claim before gateway I/O. Only claimed=true authorizes the first
// dispatch; a processing retry needs provider lookup/recovery using the same key.
export async function claimPayoutForProcessing(
  trx: Transaction<Database>,
  input: PayoutProcessingInput,
): Promise<PayoutProcessingResult> {
  const command = preparePayoutProcessing(input);
  const payout = await lockPayoutById(trx, command);
  if (!payout) throw new PayoutError("payout_not_found");
  assertManagedPayout(payout);
  if (payout.status === "processing" && payout.processing_started_at !== null)
    return {
      payout,
      claimed: false,
      provider_idempotency_key: payoutProviderIdempotencyKey(payout),
    };
  if (payout.status !== "requested") throw new PayoutError("not_processable");
  const scope = {
    ...command,
    acquirer_id: payout.acquirer_id,
    wallet_id: payout.wallet_id,
    bank_account_id: payout.bank_account_id,
    currency: payout.currency,
  };
  const wallet = await lockWalletById(trx, scope);
  if (!wallet || wallet.status !== "active" || wallet.held_by !== payout.acquirer_id)
    throw new PayoutError("wallet_not_eligible");
  const partner = await lockActiveMerchantAcquirerAccount(trx, scope);
  if (!partner || partner.id !== payout.merchant_acquirer_account_id)
    throw new PayoutError("partner_not_eligible");
  const identity = await findLatestMerchantVerification(trx, scope);
  if (
    !identity ||
    identity.status !== "verified" ||
    identity.level === null ||
    tierRank[identity.level] < tierRank[wallet.tier]
  )
    throw new PayoutError("verification_required");
  const bank = await lockEligibleBankAccountForPayout(trx, scope);
  if (!bank || bank.bank_verification_id !== payout.bank_verification_id)
    throw new PayoutError("bank_not_eligible");
  const limits = await findWalletTierLimits(trx, wallet.tier);
  if (!limits || limits.max_single_txn_minor <= 0n) throw new PayoutError("limits_invalid");
  if (payout.amount_minor + payout.fee_minor > limits.max_single_txn_minor)
    throw new PayoutError("single_transaction_limit");
  const safeguard = await findPartnerSafeguardBalance(trx, scope);
  if (!safeguard || safeguard.balance_minor < payout.amount_minor)
    throw new PayoutError("safeguard_not_ready");
  const claimed = await trx
    .updateTable("payouts")
    .set({ status: "processing" })
    .where("id", "=", payout.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("mode", "=", command.mode)
    .where("status", "=", "requested")
    .returning(payoutColumns)
    .executeTakeFirstOrThrow();
  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "payout.processing",
    target: { kind: "payout", id: payout.id },
    metadata: {
      mode: command.mode,
      ...(command.request_id === undefined ? {} : { request_id: command.request_id }),
    },
  });
  return {
    payout: claimed,
    claimed: true,
    provider_idempotency_key: payoutProviderIdempotencyKey(claimed),
  };
}

// Persist an accepted/pending transfer reference. No funds move at this stage.
export async function recordPayoutSubmission(
  trx: Transaction<Database>,
  input: RecordPayoutSubmissionInput,
): Promise<PayoutCommandResult> {
  const command = preparePayoutSubmission(input);
  const payout = await lockPayoutById(trx, command);
  if (!payout) throw new PayoutError("payout_not_found");
  assertManagedPayout(payout);
  assertPayoutPartner(payout, command);
  if (
    payout.partner_ref === command.partner_ref &&
    ["processing", "paid", "failed"].includes(payout.status)
  )
    return { payout, replayed: true };
  if (payout.status !== "processing" || payout.processing_started_at === null)
    throw new PayoutError("not_processable");
  const updated = await trx
    .updateTable("payouts")
    .set({ partner_ref: command.partner_ref })
    .where("id", "=", payout.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("mode", "=", command.mode)
    .returning(payoutColumns)
    .executeTakeFirstOrThrow();
  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "payout.submitted",
    target: { kind: "payout", id: payout.id },
    metadata: {
      mode: command.mode,
      ...(command.request_id === undefined ? {} : { request_id: command.request_id }),
    },
  });
  return { payout: updated, replayed: false };
}
