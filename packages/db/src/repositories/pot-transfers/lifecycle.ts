import { normalizeLedgerActor } from "../ledger/validation.js";
import { assertPaymentProviderId } from "../payment-providers/validation.js";
import type { Pot } from "../pots/types.js";
import { billingCurrency, billingUuid } from "../shared/billing.js";
import { assertPrintableKey } from "../shared/validation.js";
import { PotTransferOutcomeConflictError } from "./errors.js";
import type {
  ConfirmPotTransferFailedInput,
  PaymentProviderPotTransferResultInput,
  PotTransfer,
  RecordPotTransferSubmissionInput,
} from "./types.js";
import {
  assertPotTransferAmount,
  normalizePotTransferDirection,
  normalizePotTransferTarget,
} from "./validation.js";

const providerFailureCodes = [
  "provider_rejected",
  "transfer_failed",
] as const satisfies readonly ConfirmPotTransferFailedInput["failure_code"][];

function normalizeProviderReference(value: string): string {
  assertPrintableKey(value, "Pot transfer provider reference");
  return value;
}

export function preparePaymentProviderPotTransferResult(
  input: PaymentProviderPotTransferResultInput,
) {
  const target = normalizePotTransferTarget(input);
  const amountMinor = input.amount_minor;
  const paymentProviderId = input.payment_provider_id;
  const transferReference = input.provider_transfer_reference;

  assertPotTransferAmount(amountMinor);
  assertPaymentProviderId(paymentProviderId);

  const requestId =
    input.request_id === undefined ? undefined : billingUuid(input.request_id);

  return {
    ...target,
    actor: normalizeLedgerActor(input.actor),
    payment_provider_id: paymentProviderId,
    provider_pot_reference: normalizeProviderReference(
      input.provider_pot_reference,
    ),
    provider_transfer_reference:
      transferReference === null
        ? null
        : normalizeProviderReference(transferReference),
    direction: normalizePotTransferDirection(input.direction),
    amount_minor: amountMinor,
    currency: billingCurrency(input.currency),
    ...(requestId === undefined ? {} : { request_id: requestId }),
  };
}

export function preparePotTransferSubmission(
  input: RecordPotTransferSubmissionInput,
) {
  const command = preparePaymentProviderPotTransferResult(input);
  const reference = command.provider_transfer_reference;

  if (reference === null) {
    throw new RangeError("Pot transfer submission requires a provider reference");
  }

  return { ...command, provider_transfer_reference: reference };
}

export function preparePotTransferFailed(input: ConfirmPotTransferFailedInput) {
  const command = preparePaymentProviderPotTransferResult(input);
  const failureCode = providerFailureCodes.find(
    (code) => code === input.failure_code,
  );

  if (failureCode === undefined) {
    throw new RangeError("Unknown definitive pot transfer failure code");
  }

  return { ...command, failure_code: failureCode };
}

export function assertPotTransferResult(
  transfer: PotTransfer,
  pot: Pot,
  input: ReturnType<typeof preparePaymentProviderPotTransferResult>,
): void {
  const referenceIsPinned =
    transfer.provider_transfer_reference !== null ||
    ["succeeded", "failed", "canceled"].includes(transfer.status);

  if (
    input.pot_transfer_id !== transfer.id ||
    input.merchant_id !== transfer.merchant_id ||
    input.pot_id !== transfer.pot_id ||
    pot.id !== transfer.pot_id ||
    pot.merchant_id !== transfer.merchant_id ||
    pot.wallet_id !== transfer.wallet_id ||
    pot.currency !== transfer.currency ||
    pot.payment_provider_id !== transfer.payment_provider_id ||
    input.payment_provider_id !== transfer.payment_provider_id ||
    input.provider_pot_reference !== pot.provider_pot_reference ||
    input.direction !== transfer.direction ||
    input.amount_minor !== transfer.amount_minor ||
    input.currency !== transfer.currency ||
    (referenceIsPinned &&
      input.provider_transfer_reference !== transfer.provider_transfer_reference)
  ) {
    throw new PotTransferOutcomeConflictError();
  }
}