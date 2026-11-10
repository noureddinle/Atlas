import { AppError, assertPositiveMinor } from "@software/shared";
import type {
  CallbackResult,
  CreatePaymentInput,
  CreatePaymentResult,
  PaymentGateway,
} from "../../payments/types.js";
import type { CmiTestOptions } from "./types.js";

export function createCmiTestGateway(
  options: CmiTestOptions = {},
): PaymentGateway {
  async function buildHostedForm(
    input: CreatePaymentInput,
  ): Promise<CreatePaymentResult> {
    assertPositiveMinor(input.amountMinor);

    if (!options.hostedPageUrl) {
      throw new AppError(
        "gateway_error",
        "CMI test stub requires an explicitly configured hosted page URL",
      );
    }

    return {
      redirectUrl: options.hostedPageUrl,
      orderRef: input.orderRef,
      formFields: {
        oid: input.orderRef,
        amount: `${input.amountMinor / 100n}.${(input.amountMinor % 100n)
          .toString()
          .padStart(2, "0")}`,
        currency: "504",
        okUrl: input.successUrl,
        failUrl: input.cancelUrl,
        callbackUrl: input.callbackUrl,
      },
    };
  }

  return {
    createPayment: buildHostedForm,

    recoverPayment: buildHostedForm,

    async verifyCallback(): Promise<CallbackResult> {
      return { kind: "invalid_signature" };
    },

    async refund(input) {
      assertPositiveMinor(input.amountMinor);

      return {
        status: "pending",
        providerRefundReference: `mock-refund:${input.orderRef}`,
      };
    },
  };
}