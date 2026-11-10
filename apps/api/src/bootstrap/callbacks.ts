import type { Config } from "@software/config";
import {
  type DatabaseClient,
  findMerchantPaymentProviderAccount,
  findPaymentProviderById,
  type Payment,
} from "@software/db";
import {
  getPaymentGateway,
  type PaymentGateway,
} from "@software/gateways";
import { AppError } from "@software/shared";

export function createCallbackGatewayResolver({
  db,
  config,
}: {
  db: DatabaseClient;
  config: Pick<Config, "NODE_ENV">;
}) {
  return async (payment: Payment): Promise<PaymentGateway> => {
    if (payment.merchant_payment_provider_account_id === null) {
      throw new AppError(
        "service_unavailable",
        "Payment callback routing is unavailable.",
      );
    }

    const [provider, account] = await Promise.all([
      findPaymentProviderById(db, payment.payment_provider_id),

      findMerchantPaymentProviderAccount(db, {
        merchant_id: payment.merchant_id,
        payment_provider_id: payment.payment_provider_id,
        mode: payment.mode,
      }),
    ]);

    if (
      !provider ||
      !account ||
      account.id !== payment.merchant_payment_provider_account_id
    ) {
      throw new AppError(
        "service_unavailable",
        "Payment callback routing is unavailable.",
      );
    }

    switch (provider.code) {
      case "cmi_test":
      case "cmi-test": {
        if (
          payment.mode !== "test" ||
          config.NODE_ENV === "production"
        ) {
          throw new AppError(
            "service_unavailable",
            "Synthetic payment gateways require a non-production test payment.",
          );
        }

        return getPaymentGateway(provider.code);
      }

      default:
        throw new AppError(
          "service_unavailable",
          "Payment callback gateway is not configured.",
        );
    }
  };
}