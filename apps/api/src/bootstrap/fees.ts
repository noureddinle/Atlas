import { type FeesConfig, feesEnvSchema } from "@atlas/config";
import type { PayoutsServiceOptions } from "../modules/payouts/index.js";

export function createPayoutFeePolicy(
  config?: FeesConfig,
): PayoutsServiceOptions["quoteFee"] {
  const settings = feesEnvSchema.parse(config ?? {});
  const basisPoints = BigInt(settings.FEE_BASIS_POINTS);

  return async (_trx, input) => {
    return (input.amount_minor * basisPoints + 5_000n) / 10_000n;
  };
}