import { normalizeLedgerActor } from "../ledger/validation.js";
import { assertPaymentProviderId } from "../payment-providers/validation.js";
import { billingCurrency, billingUuid } from "../shared/billing.js";
import { assertPrintableKey } from "../shared/validation.js";
import { PotOutcomeConflictError } from "./errors.js";
import type {
  PaymentProviderPotOpeningResultInput,
  Pot,
  RecordPotOpeningSubmissionInput,
} from "./types.js";
import { normalizePotTarget } from "./validation.js";

export function preparePaymentProviderPotOpeningResult(
  input: PaymentProviderPotOpeningResultInput,
) {
  const target = normalizePotTarget(input);
  const paymentProviderId = input.payment_provider_id;
  const reference = input.provider_pot_reference;

  assertPaymentProviderId(paymentProviderId);

  if (reference !== null) {
    assertPrintableKey(reference, "Pot provider reference");
  }

  const requestId =
    input.request_id === undefined ? undefined : billingUuid(input.request_id);

  return {
    ...target,
    wallet_id: billingUuid(input.wallet_id),
    payment_provider_id: paymentProviderId,
    currency: billingCurrency(input.currency),
    provider_pot_reference: reference,
    actor: normalizeLedgerActor(input.actor),
    ...(requestId === undefined ? {} : { request_id: requestId }),
  };
}

export function preparePotOpeningSubmission(
  input: RecordPotOpeningSubmissionInput,
) {
  const command = preparePaymentProviderPotOpeningResult(input);
  const reference = command.provider_pot_reference;

  if (reference === null) {
    throw new RangeError("Pot opening submission requires a provider reference");
  }

  return { ...command, provider_pot_reference: reference };
}

export function assertPotOpeningResult(
  pot: Pot,
  input: ReturnType<typeof preparePaymentProviderPotOpeningResult>,
): void {
  const referenceIsPinned =
    pot.provider_pot_reference !== null || pot.status !== "opening";

  if (
    input.pot_id !== pot.id ||
    input.merchant_id !== pot.merchant_id ||
    input.wallet_id !== pot.wallet_id ||
    input.payment_provider_id !== pot.payment_provider_id ||
    input.currency !== pot.currency ||
    (referenceIsPinned &&
      input.provider_pot_reference !== pot.provider_pot_reference)
  ) {
    throw new PotOutcomeConflictError();
  }
}