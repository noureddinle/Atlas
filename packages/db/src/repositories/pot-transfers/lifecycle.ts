import { normalizeLedgerActor } from "../ledger/validation.js";
import { assertPaymentProviderId } from "../payment-providers/validation.js";
import { billingCurrency, billingUuid } from "../shared/billing.js";
import { assertPrintableKey } from "../shared/validation.js";
import type { TransferPots } from "./context.js";
import { PotTransferOutcomeConflictError } from "./errors.js";
import type {
  ConfirmPotTransferFailedInput,
  PaymentProviderPotTransferResultInput,
  PotTransfer,
  RecordPotTransferSubmissionInput,
} from "./types.js";
import { assertPotTransferAmount, normalizePotTransferTarget } from "./validation.js";

const providerFailureCodes = [
  "provider_rejected",
  "transfer_failed",
] as const satisfies readonly ConfirmPotTransferFailedInput["failure_code"][];

function normalizeProviderReference(value: string): string {
  assertPrintableKey(value, "Pot transfer provider reference");
  return value;
}

function normalizeEndpointReference(value: string | null): string | null {
  return value === null ? null : normalizeProviderReference(value);
}

export function preparePaymentProviderPotTransferResult(
  input: PaymentProviderPotTransferResultInput,
) {
  const target = normalizePotTransferTarget(input);
  const amountMinor = input.amount_minor;
  const paymentProviderId = input.payment_provider_id;

  assertPotTransferAmount(amountMinor);
  assertPaymentProviderId(paymentProviderId);

  const requestId = input.request_id === undefined ? undefined : billingUuid(input.request_id);

  return {
    ...target,
    actor: normalizeLedgerActor(input.actor),
    payment_provider_id: paymentProviderId,
    source_provider_pot_reference: normalizeEndpointReference(input.source_provider_pot_reference),
    destination_provider_pot_reference: normalizeEndpointReference(
      input.destination_provider_pot_reference,
    ),
    provider_transfer_reference: normalizeEndpointReference(input.provider_transfer_reference),
    amount_minor: amountMinor,
    currency: billingCurrency(input.currency),
    ...(requestId === undefined ? {} : { request_id: requestId }),
  };
}

export function preparePotTransferSubmission(input: RecordPotTransferSubmissionInput) {
  const command = preparePaymentProviderPotTransferResult(input);
  const reference = command.provider_transfer_reference;

  if (reference === null) {
    throw new RangeError("Pot transfer submission requires a provider reference");
  }

  return { ...command, provider_transfer_reference: reference };
}

export function preparePotTransferFailed(input: ConfirmPotTransferFailedInput) {
  const command = preparePaymentProviderPotTransferResult(input);
  const failureCode = providerFailureCodes.find((code) => code === input.failure_code);

  if (failureCode === undefined) {
    throw new RangeError("Unknown definitive pot transfer failure code");
  }

  return { ...command, failure_code: failureCode };
}

/** The provider result must name this transfer's exact route, amount and currency. */
export function assertPotTransferResult(
  transfer: PotTransfer,
  pots: TransferPots,
  input: ReturnType<typeof preparePaymentProviderPotTransferResult>,
): void {
  const referenceIsPinned =
    transfer.provider_transfer_reference !== null ||
    ["succeeded", "failed", "canceled"].includes(transfer.status);

  if (
    input.pot_transfer_id !== transfer.id ||
    input.merchant_id !== transfer.merchant_id ||
    (pots.source?.id ?? null) !== transfer.source_pot_id ||
    (pots.destination?.id ?? null) !== transfer.destination_pot_id ||
    input.payment_provider_id !== transfer.payment_provider_id ||
    input.source_provider_pot_reference !== (pots.source?.provider_pot_reference ?? null) ||
    input.destination_provider_pot_reference !==
      (pots.destination?.provider_pot_reference ?? null) ||
    input.amount_minor !== transfer.amount_minor ||
    input.currency !== transfer.currency ||
    (referenceIsPinned &&
      input.provider_transfer_reference !== transfer.provider_transfer_reference)
  ) {
    throw new PotTransferOutcomeConflictError();
  }
}
