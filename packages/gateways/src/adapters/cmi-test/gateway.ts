import { AppError, assertPositiveMinor } from "@software/shared";
import type {
  CreatePaymentInput,
  CreatePaymentResult,
  PaymentGateway,
} from "../../payments/types.js";
import { verifyHash } from "./signature.js";
import type { CmiTestOptions } from "./types.js";

export function createCmiTestGateway(options: CmiTestOptions = {}): PaymentGateway {
  async function buildHostedForm(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    assertPositiveMinor(input.amountMinor);
    if (!options.hostedPageUrl)
      throw new AppError(
        "gateway_error",
        "CMI test stub requires an explicitly configured hosted page URL",
      );
    return {
      redirectUrl: options.hostedPageUrl,
      orderRef: input.orderRef,
      formFields: {
        oid: input.orderRef,
        amount: `${input.amountMinor / 100n}.${(input.amountMinor % 100n).toString().padStart(2, "0")}`,
        currency: "504",
        okUrl: input.successUrl,
        failUrl: input.cancelUrl,
        callbackUrl: input.callbackUrl,
      },
    };
  }
  return {
    createPayment: buildHostedForm,
    // This synthetic adapter only constructs a form locally; it never submits a charge.
    recoverPayment: buildHostedForm,
    async verifyCallback(rawBody, headers) {
      const fields = new URLSearchParams(rawBody);
      const signature = headers["x-cmi-signature"];
      return {
        valid: verifyHash(rawBody, typeof signature === "string" ? signature : undefined),
        orderRef: fields.get("oid") ?? "",
        // Unverified fields never report payment success. Do not trust them or persist transitions.
        status: "pending",
        providerTransactionReference: fields.get("TransId"),
        raw: rawBody,
      };
    },
    async refund(input) {
      assertPositiveMinor(input.amountMinor);
      // TODO: integrate the paymentProvider's refund API; this is a synthetic acknowledgement only.
      return { status: "pending", providerRefundReference: `mock-refund:${input.orderRef}` };
    },
  };
}
