import { CurrencySchema } from "@atlas/contract";
import type { PotTransferProcessingResult } from "@atlas/db";
import type {
  PotGateway,
  PotTransferGatewayInput,
  PotTransferGatewayResult,
} from "@atlas/gateways";
import { PotTransferProcessingError } from "../../modules/pots/errors.js";
import type {
  PotTransferProviderResult,
  PotTransfersServiceOptions,
} from "../../modules/pots/index.js";

function toProviderResult(
  result: PotTransferGatewayResult,
  walletId: string,
): PotTransferProviderResult {
  if (
    result === null ||
    typeof result !== "object" ||
    result.walletId !== walletId
  ) {
    throw new PotTransferProcessingError("result_binding_mismatch");
  }

  const binding = {
    merchant_id: result.merchantId,
    pot_id: result.potId,
    pot_transfer_id: result.potTransferId,
    payment_provider_id: result.paymentProviderId,
    provider_pot_reference: result.providerPotReference,
    direction: result.direction,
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
  resolveGateway: (
    paymentProviderId: number,
  ) => PotGateway | Promise<PotGateway>,
): Omit<PotTransfersServiceOptions, "db"> {
  async function prepare(
    claim: PotTransferProcessingResult,
    signal?: AbortSignal,
  ) {
    signal?.throwIfAborted();

    const { transfer } = claim;

    const input: PotTransferGatewayInput = {
      merchantId: transfer.merchant_id,
      walletId: transfer.wallet_id,
      potId: transfer.pot_id,
      potTransferId: transfer.id,
      paymentProviderId: transfer.payment_provider_id,
      currency: CurrencySchema.parse(transfer.currency),
      providerPotReference: claim.provider_pot_reference,
      providerTransferReference: transfer.provider_transfer_reference,
      direction: transfer.direction,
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
      const walletId = input.walletId;
      signal?.throwIfAborted();

      const result = await gateway.submitPotTransfer(input, signal);
      signal?.throwIfAborted();

      return toProviderResult(result, walletId);
    },

    async recoverPotTransfer(claim, signal) {
      const { gateway, input } = await prepare(claim, signal);
      const walletId = input.walletId;
      signal?.throwIfAborted();

      const result = await gateway.recoverPotTransfer(input, signal);
      signal?.throwIfAborted();

      return result === null ? null : toProviderResult(result, walletId);
    },
  };
}