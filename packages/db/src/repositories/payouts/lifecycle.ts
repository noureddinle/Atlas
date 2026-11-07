import { assertAcquirerId } from "../acquirers/validation.js";
import {
  MAX_LEDGER_AMOUNT,
  normalizeLedgerActor,
  normalizeLedgerScope,
  normalizeLedgerUuid,
} from "../ledger/validation.js";
import { PayoutError, PayoutOutcomeConflictError } from "./errors.js";
import type {
  PartnerPayoutResultInput,
  Payout,
  PayoutProcessingInput,
  RecordPayoutSubmissionInput,
} from "./types.js";

export const payoutFailureCodes = [
  "rejected",
  "invalid_destination",
  "account_closed",
  "compliance_rejected",
  "insufficient_partner_funds",
  "transfer_failed",
] as const;

export function preparePayoutProcessing(input: PayoutProcessingInput) {
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);
  return {
    ...normalizeLedgerScope(input),
    payout_id: normalizeLedgerUuid(input.payout_id),
    actor: normalizeLedgerActor(input.actor),
    ...(requestId === undefined ? {} : { request_id: requestId }),
  };
}

export function preparePayoutSubmission(input: RecordPayoutSubmissionInput) {
  const command = preparePayoutProcessing(input);
  assertAcquirerId(input.acquirer_id);
  if (typeof input.partner_ref !== "string" || !/^[!-~]{1,255}$/.test(input.partner_ref))
    throw new RangeError(
      "Partner transfer reference must be 1-255 printable non-space ASCII characters",
    );
  return { ...command, acquirer_id: input.acquirer_id, partner_ref: input.partner_ref };
}

export function preparePartnerPayoutResult(input: PartnerPayoutResultInput) {
  const command = preparePayoutSubmission(input);
  if (
    typeof input.amount_minor !== "bigint" ||
    input.amount_minor <= 0n ||
    input.amount_minor > MAX_LEDGER_AMOUNT
  )
    throw new RangeError("Partner payout amount must be positive BIGINT centimes");
  if (typeof input.currency !== "string" || !/^[A-Z]{3}$/.test(input.currency))
    throw new RangeError("Partner payout currency must contain three uppercase letters");
  return { ...command, amount_minor: input.amount_minor, currency: input.currency };
}

type ManagedPayout = Payout & {
  acquirer_id: number;
  reservation_transaction_id: string;
  merchant_acquirer_account_id: string;
  bank_verification_id: string;
};
export function assertManagedPayout(payout: Payout): asserts payout is ManagedPayout {
  if (
    payout.acquirer_id === null ||
    payout.reservation_transaction_id === null ||
    payout.merchant_acquirer_account_id === null ||
    payout.bank_verification_id === null
  )
    throw new PayoutError("legacy_metadata_missing");
}

export function assertPayoutPartner(
  payout: Payout,
  input: { acquirer_id: number; partner_ref: string },
): void {
  if (
    payout.acquirer_id !== input.acquirer_id ||
    (payout.partner_ref !== null && payout.partner_ref !== input.partner_ref)
  )
    throw new PayoutOutcomeConflictError();
}

export function assertPayoutResult(
  payout: Payout,
  input: { acquirer_id: number; partner_ref: string; amount_minor: bigint; currency: string },
): void {
  assertPayoutPartner(payout, input);
  if (payout.amount_minor !== input.amount_minor || payout.currency !== input.currency)
    throw new PayoutOutcomeConflictError();
}

export function payoutProviderIdempotencyKey(payout: Payout): string {
  return `software:payout:${payout.mode}:${payout.id}`;
}
