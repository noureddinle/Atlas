import { CurrencySchema } from "@atlas/contract";
import type { PotOpeningResult } from "@atlas/db";
import type { PotGateway, PotOpeningGatewayInput, PotOpeningGatewayResult } from "@atlas/gateways";
import { PotOpeningProcessingError } from "../../modules/pots/errors.js";
import type {
  PotOpeningProviderResult,
  PotOpeningsServiceOptions,
} from "../../modules/pots/index.js";

function toProviderResult(result: PotOpeningGatewayResult): PotOpeningProviderResult {
  if (result === null || typeof result !== "object") {
    throw new PotOpeningProcessingError("result_binding_mismatch");
  }

  const binding = {
    merchant_id: result.merchantId,
    wallet_id: result.walletId,
    pot_id: result.potId,
    payment_provider_id: result.paymentProviderId,
    currency: result.currency,
  };

  switch (result.status) {
    case "pending":
      return {
        ...binding,
        status: "pending",
        provider_pot_reference: result.providerPotReference,
      };

    case "active":
      return {
        ...binding,
        status: "active",
        provider_pot_reference: result.providerPotReference,
        rib_last4: result.ribLast4,
      };

    case "failed":
      return {
        ...binding,
        status: "failed",
        provider_pot_reference: result.providerPotReference,
      };

    default:
      throw new PotOpeningProcessingError("result_binding_mismatch");
  }
}

export function createPotOpeningGatewayCallbacks(
  resolveGateway: (paymentProviderId: number) => PotGateway | Promise<PotGateway>,
): Omit<PotOpeningsServiceOptions, "db"> {
  async function prepare(claim: PotOpeningResult, signal?: AbortSignal) {
    signal?.throwIfAborted();

    const input: PotOpeningGatewayInput = {
      merchantId: claim.pot.merchant_id,
      walletId: claim.pot.wallet_id,
      potId: claim.pot.id,
      paymentProviderId: claim.pot.payment_provider_id,
      currency: CurrencySchema.parse(claim.pot.currency),
      idempotencyKey: claim.provider_idempotency_key,
      providerPotReference: claim.pot.provider_pot_reference,
    };

    const gateway = await resolveGateway(input.paymentProviderId);
    signal?.throwIfAborted();

    return { gateway, input };
  }

  return {
    async submitPotOpening(claim, signal) {
      const { gateway, input } = await prepare(claim, signal);
      signal?.throwIfAborted();

      const result = await gateway.submitPotOpening(input, signal);
      signal?.throwIfAborted();

      return toProviderResult(result);
    },

    async recoverPotOpening(claim, signal) {
      const { gateway, input } = await prepare(claim, signal);
      signal?.throwIfAborted();

      const result = await gateway.recoverPotOpening(input, signal);
      signal?.throwIfAborted();

      return result === null ? null : toProviderResult(result);
    },
  };
}
