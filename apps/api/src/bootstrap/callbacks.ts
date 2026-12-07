import type { Config } from "@atlas/config";
import {
  type DatabaseClient,
  findPaymentProviderById,
  findProviderAccount,
  type Payment,
} from "@atlas/db";
import { getPaymentGateway, type PaymentGateway, SIMULATOR_PROVIDER_CODE } from "@atlas/gateways";
import { AppError } from "@atlas/shared";

export interface CallbackGatewayResolverOptions {
  db: DatabaseClient;
  config: Pick<Config, "NODE_ENV">;

  /** Local partner simulator gateway, present only when it was explicitly enabled. */
  simulator?: PaymentGateway;
}

export function createCallbackGatewayResolver({
  db,
  config,
  simulator,
}: CallbackGatewayResolverOptions) {
  return async (payment: Payment): Promise<PaymentGateway> => {
    if (payment.provider_account_id === null) {
      throw new AppError("service_unavailable", "Payment callback routing is unavailable.");
    }

    const [provider, account] = await Promise.all([
      findPaymentProviderById(db, payment.payment_provider_id),

      findProviderAccount(db, {
        merchant_id: payment.merchant_id,
        payment_provider_id: payment.payment_provider_id,
      }),
    ]);

    if (!provider || !account || account.id !== payment.provider_account_id) {
      throw new AppError("service_unavailable", "Payment callback routing is unavailable.");
    }

    switch (provider.code) {
      case "cmi_test":
      case "cmi-test": {
        // Synthetic gateways are controlled by trusted server configuration only.
        if (config.NODE_ENV === "production") {
          throw new AppError(
            "service_unavailable",
            "Synthetic payment gateways are unavailable in production.",
          );
        }

        return getPaymentGateway(provider.code);
      }

      case SIMULATOR_PROVIDER_CODE: {
        if (config.NODE_ENV === "production") {
          throw new AppError(
            "service_unavailable",
            "Synthetic payment gateways are unavailable in production.",
          );
        }

        if (!simulator) {
          throw new AppError("service_unavailable", "Payment callback gateway is not configured.");
        }

        return simulator;
      }

      default:
        throw new AppError("service_unavailable", "Payment callback gateway is not configured.");
    }
  };
}
