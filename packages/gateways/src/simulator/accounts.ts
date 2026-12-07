import type {
  AccountOnboardingGateway,
  AccountOpeningGatewayInput,
  AccountOpeningGatewayResult,
  ApplicationGatewayInput,
  ApplicationGatewayResult,
} from "../accounts/onboarding/types.js";
import {
  bindReference,
  SIMULATOR_PROVIDER_CODE,
  simulatorReference,
  simulatorRibLast4,
} from "./references.js";

/**
 * Local partner that approves MAD applications and opens their Main account.
 * Outcomes depend only on the instruction, so submission and recovery agree.
 */
export function createSimulatorAccountOnboardingGateway(): AccountOnboardingGateway {
  function decideApplication(
    input: ApplicationGatewayInput,
    signal?: AbortSignal,
  ): ApplicationGatewayResult {
    signal?.throwIfAborted();
    const reference = bindReference(
      "application",
      input.providerApplicationReference,
      simulatorReference("application", [
        input.merchantId,
        input.applicationId,
        input.paymentProviderId,
        input.idempotencyKey,
      ]),
    );

    return {
      merchantId: input.merchantId,
      applicationId: input.applicationId,
      paymentProviderId: input.paymentProviderId,
      providerApplicationReference: reference,
      status: input.business.currency === "MAD" ? "approved" : "rejected",
    };
  }

  function openAccount(
    input: AccountOpeningGatewayInput,
    signal?: AbortSignal,
  ): AccountOpeningGatewayResult {
    signal?.throwIfAborted();
    const reference = bindReference(
      "account opening",
      input.providerAccountReference,
      simulatorReference("account", [
        input.merchantId,
        input.mainAccountOpeningId,
        input.paymentProviderId,
        input.currency,
        input.providerApplicationReference,
        input.idempotencyKey,
      ]),
    );

    return {
      merchantId: input.merchantId,
      mainAccountOpeningId: input.mainAccountOpeningId,
      paymentProviderId: input.paymentProviderId,
      currency: input.currency,
      status: "active",
      providerAccountReference: reference,
      ribLast4: simulatorRibLast4(reference),
    };
  }

  return {
    paymentProviderCode: SIMULATOR_PROVIDER_CODE,
    submitApplication: async (input, signal) => decideApplication(input, signal),
    recoverApplication: async (input, signal) => decideApplication(input, signal),
    submitAccountOpening: async (input, signal) => openAccount(input, signal),
    recoverAccountOpening: async (input, signal) => openAccount(input, signal),
  };
}
