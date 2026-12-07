import type {
  PotClosureGatewayInput,
  PotClosureGatewayResult,
  PotGateway,
  PotGatewayContext,
  PotOpeningGatewayInput,
  PotOpeningGatewayResult,
  PotTransferEndpoint,
  PotTransferGatewayContext,
  PotTransferGatewayInput,
  PotTransferGatewayResult,
} from "../pots/types.js";
import {
  bindReference,
  SIMULATOR_PROVIDER_CODE,
  SimulatorBindingError,
  simulatorReference,
  simulatorRibLast4,
} from "./references.js";

function potReference(scope: {
  merchantId: string;
  walletId: string;
  potId: string;
  paymentProviderId: number;
  currency: string;
}): string {
  return simulatorReference("pot", [
    scope.merchantId,
    scope.walletId,
    scope.potId,
    scope.paymentProviderId,
    scope.currency,
  ]);
}

function context(input: PotGatewayContext): PotGatewayContext {
  return {
    merchantId: input.merchantId,
    walletId: input.walletId,
    potId: input.potId,
    paymentProviderId: input.paymentProviderId,
    currency: input.currency,
  };
}

/** Local partner that opens, closes and moves money between Main and its pots. */
export function createSimulatorPotGateway(): PotGateway {
  function open(input: PotOpeningGatewayInput, signal?: AbortSignal): PotOpeningGatewayResult {
    signal?.throwIfAborted();
    const reference = bindReference("pot opening", input.providerPotReference, potReference(input));

    return {
      ...context(input),
      status: "active",
      providerPotReference: reference,
      ribLast4: simulatorRibLast4(reference),
    };
  }

  function close(input: PotClosureGatewayInput, signal?: AbortSignal): PotClosureGatewayResult {
    signal?.throwIfAborted();
    const reference = bindReference("pot closure", input.providerPotReference, potReference(input));

    return { ...context(input), providerPotReference: reference, status: "closed" };
  }

  function endpoint(input: PotTransferGatewayInput, value: PotTransferEndpoint): string {
    if (value.kind === "main") return "main";
    const expected = potReference({ ...input, potId: value.potId });
    if (value.providerPotReference !== expected) throw new SimulatorBindingError("pot transfer");
    return expected;
  }

  function transfer(
    input: PotTransferGatewayInput,
    signal?: AbortSignal,
  ): PotTransferGatewayResult {
    signal?.throwIfAborted();
    const source = endpoint(input, input.source);
    const destination = endpoint(input, input.destination);
    if (source === destination || input.amountMinor <= 0n) {
      throw new SimulatorBindingError("pot transfer");
    }
    const reference = bindReference(
      "pot transfer",
      input.providerTransferReference,
      simulatorReference("transfer", [
        input.merchantId,
        input.walletId,
        input.potTransferId,
        input.paymentProviderId,
        input.currency,
        input.amountMinor,
        source,
        destination,
        input.idempotencyKey,
      ]),
    );
    const result: PotTransferGatewayContext = {
      merchantId: input.merchantId,
      walletId: input.walletId,
      potTransferId: input.potTransferId,
      paymentProviderId: input.paymentProviderId,
      currency: input.currency,
      source: input.source,
      destination: input.destination,
      amountMinor: input.amountMinor,
    };

    return { ...result, status: "succeeded", providerTransferReference: reference };
  }

  return {
    paymentProviderCode: SIMULATOR_PROVIDER_CODE,
    submitPotOpening: async (input, signal) => open(input, signal),
    recoverPotOpening: async (input, signal) => open(input, signal),
    submitPotClosure: async (input, signal) => close(input, signal),
    recoverPotClosure: async (input, signal) => close(input, signal),
    submitPotTransfer: async (input, signal) => transfer(input, signal),
    recoverPotTransfer: async (input, signal) => transfer(input, signal),
  };
}
