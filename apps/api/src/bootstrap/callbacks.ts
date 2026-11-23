import type { Config } from "@atlas/config";
import {
  type DatabaseClient,
  findPaymentProviderById,
  findProviderAccount,
  type Payment,
} from "@atlas/db";
import { getPaymentGateway, type PaymentGateway } from "@atlas/gateways";
import { AppError } from "@atlas/shared";

export function createCallbackGatewayResolver({
  db,
  config,
}: {
  db: DatabaseClient;
  config: Pick<Config, "NODE_ENV">;
}) {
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

      default:
        throw new AppError("service_unavailable", "Payment callback gateway is not configured.");
    }
  };
}
