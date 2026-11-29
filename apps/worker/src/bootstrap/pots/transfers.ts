import { CurrencySchema } from "@atlas/contract";
import type { PotTransferProcessingResult } from "@atlas/db";
import type {
  PotGateway,
  PotTransferEndpoint,
  PotTransferGatewayInput,
  PotTransferGatewayResult,
} from "@atlas/gateways";
import { PotTransferProcessingError } from "../../modules/pots/errors.js";
import type {
  PotTransferProviderResult,
  PotTransfersServiceOptions,
} from "../../modules/pots/index.js";

function endpoint(potId: string | null, reference: string | null): PotTransferEndpoint {
  if (potId === null) return { kind: "main" };
  if (reference === null) throw new PotTransferProcessingError("result_binding_mismatch");
  return { kind: "pot", potId, providerPotReference: reference };
}

function endpointReference(value: PotTransferEndpoint, potId: string | null): string | null {
  if (value.kind === "main") {
    if (potId !== null) throw new PotTransferProcessingError("result_binding_mismatch");
    return null;
  }
  if (value.potId !== potId) throw new PotTransferProcessingError("result_binding_mismatch");
  return value.providerPotReference;
}

function toProviderResult(
  result: PotTransferGatewayResult,
  claim: PotTransferProcessingResult,
): PotTransferProviderResult {
  if (
    result === null ||
    typeof result !== "object" ||
    result.walletId !== claim.transfer.wallet_id
  ) {
    throw new PotTransferProcessingError("result_binding_mismatch");
  }

  const binding = {
    merchant_id: result.merchantId,
    pot_transfer_id: result.potTransferId,
    payment_provider_id: result.paymentProviderId,
    source_provider_pot_reference: endpointReference(result.source, claim.transfer.source_pot_id),
    destination_provider_pot_reference: endpointReference(
      result.destination,
      claim.transfer.destination_pot_id,
    ),
    amount_minor: result.amountMinor,
    currency: result.currency,
  };

  switch (result.status) {
    case "pending":
      return {
        ...binding,
        status: "pending",
        provider_transfer_reference: result.providerTransferReference,
      };

    case "succeeded":
      return {
        ...binding,
        status: "succeeded",
        provider_transfer_reference: result.providerTransferReference,
      };

    case "failed":
      return {
        ...binding,
        status: "failed",
        provider_transfer_reference: result.providerTransferReference,
        failure_code: result.failureCode,
      };

    default:
      throw new PotTransferProcessingError("result_binding_mismatch");
  }
}

export function createPotTransferGatewayCallbacks(
  resolveGateway: (paymentProviderId: number) => PotGateway | Promise<PotGateway>,
): Omit<PotTransfersServiceOptions, "db"> {
  async function prepare(claim: PotTransferProcessingResult, signal?: AbortSignal) {
    signal?.throwIfAborted();

    const { transfer } = claim;

    const input: PotTransferGatewayInput = {
      merchantId: transfer.merchant_id,
      walletId: transfer.wallet_id,
      potTransferId: transfer.id,
      paymentProviderId: transfer.payment_provider_id,
      currency: CurrencySchema.parse(transfer.currency),
      source: endpoint(transfer.source_pot_id, claim.source_provider_pot_reference),
      destination: endpoint(transfer.destination_pot_id, claim.destination_provider_pot_reference),
      providerTransferReference: transfer.provider_transfer_reference,
      amountMinor: transfer.amount_minor,
      idempotencyKey: claim.provider_idempotency_key,
    };

    const gateway = await resolveGateway(input.paymentProviderId);
    signal?.throwIfAborted();

    return { gateway, input };
  }

  return {
    async submitPotTransfer(claim, signal) {
      const { gateway, input } = await prepare(claim, signal);
      signal?.throwIfAborted();

      const result = await gateway.submitPotTransfer(input, signal);
      signal?.throwIfAborted();

      return toProviderResult(result, claim);
    },

    async recoverPotTransfer(claim, signal) {
      const { gateway, input } = await prepare(claim, signal);
      signal?.throwIfAborted();

      const result = await gateway.recoverPotTransfer(input, signal);
      signal?.throwIfAborted();

      return result === null ? null : toProviderResult(result, claim);
    },
  };
}
