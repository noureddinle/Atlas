import { CurrencySchema } from "@atlas/contract";
import type { PotClosureClaim } from "@atlas/db";
import type { PotClosureGatewayInput, PotClosureGatewayResult, PotGateway } from "@atlas/gateways";
import { PotClosureProcessingError } from "../../modules/pots/errors.js";
import type {
  PotClosureProviderResult,
  PotClosuresServiceOptions,
} from "../../modules/pots/index.js";

function toProviderResult(
  result: PotClosureGatewayResult,
  claim: PotClosureClaim,
): PotClosureProviderResult {
  if (
    result === null ||
    typeof result !== "object" ||
    result.walletId !== claim.pot.wallet_id ||
    result.currency !== claim.pot.currency ||
    !["pending", "closed", "refused"].includes(result.status)
  ) {
    throw new PotClosureProcessingError("result_binding_mismatch");
  }

  return {
    merchant_id: result.merchantId,
    pot_id: result.potId,
    payment_provider_id: result.paymentProviderId,
    provider_pot_reference: result.providerPotReference,
    closure_attempt_id: claim.pot.closure_attempt_id,
    status: result.status,
  };
}

export function createPotClosureGatewayCallbacks(
  resolveGateway: (paymentProviderId: number) => PotGateway | Promise<PotGateway>,
): Omit<PotClosuresServiceOptions, "db"> {
  async function prepare(claim: PotClosureClaim, signal?: AbortSignal) {
    signal?.throwIfAborted();

    const input: PotClosureGatewayInput = {
      merchantId: claim.pot.merchant_id,
      walletId: claim.pot.wallet_id,
      potId: claim.pot.id,
      paymentProviderId: claim.pot.payment_provider_id,
      currency: CurrencySchema.parse(claim.pot.currency),
      providerPotReference: claim.pot.provider_pot_reference,
      idempotencyKey: claim.provider_idempotency_key,
    };

    const gateway = await resolveGateway(input.paymentProviderId);
    signal?.throwIfAborted();
    return { gateway, input };
  }

  return {
    async submitPotClosure(claim, signal) {
      const { gateway, input } = await prepare(claim, signal);
      const result = await gateway.submitPotClosure(input, signal);
      signal?.throwIfAborted();
      return toProviderResult(result, claim);
    },

    async recoverPotClosure(claim, signal) {
      const { gateway, input } = await prepare(claim, signal);
      const result = await gateway.recoverPotClosure(input, signal);
      signal?.throwIfAborted();
      return result === null ? null : toProviderResult(result, claim);
    },
  };
}
