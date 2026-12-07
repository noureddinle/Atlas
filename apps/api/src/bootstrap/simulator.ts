import { type Config, getSimulatorConfig } from "@atlas/config";
import {
  createSimulatorAccountVerifications,
  createSimulatorPaymentGateway,
  SIMULATOR_HOSTED_ORIGIN,
} from "@atlas/gateways";
import { AppError } from "@atlas/shared";
import { createCallbackGatewayResolver } from "./callbacks.js";
import type { ApiIntegrationOptions, ApiRuntime } from "./types.js";

/**
 * Integrations for ACCOUNT_ONBOARDING_PROVIDER_CODE=simulator outside production;
 * undefined for regular startup, which leaves the simulator disabled.
 */
export function configureSimulatorIntegrations(
  config: Pick<Config, "NODE_ENV">,
  env: NodeJS.ProcessEnv = process.env,
): ((runtime: ApiRuntime) => ApiIntegrationOptions) | undefined {
  const simulator = getSimulatorConfig(env);
  if (!simulator) return undefined;

  const gateway = createSimulatorPaymentGateway({
    callbackSecret: Buffer.from(simulator.SIMULATOR_CALLBACK_SECRET, "hex"),
  });
  const verifications = createSimulatorAccountVerifications();

  return ({ db }) => {
    // Checkout and callbacks route by the payment's stored provider and provider account.
    const resolveStoredGateway = createCallbackGatewayResolver({
      db,
      config,
      simulator: gateway,
    });

    return {
      callbacks: { simulator: gateway },
      checkout: {
        async resolveProvider(payment) {
          if ((await resolveStoredGateway(payment)) !== gateway) {
            throw new AppError(
              "service_unavailable",
              "Checkout payment provider is not configured.",
            );
          }
          return { gateway, allowedHostedOrigins: [SIMULATOR_HOSTED_ORIGIN] };
        },
      },
      verifications: {
        resolveProvider: async () => ({
          paymentProviderCode: verifications.paymentProviderCode,
          supportedMethods: verifications.supportedMethods,
        }),
      },
    };
  };
}
