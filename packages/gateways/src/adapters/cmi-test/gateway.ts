import { AppError } from "@software/shared/errors";
import { assertPositiveMinor } from "@software/shared/money";
import type { AcquirerGateway } from "../../acquirer/types.js";
import { verifyHash } from "./signature.js";
import type { CmiTestOptions } from "./types.js";

export function createCmiTestGateway(options: CmiTestOptions = {}): AcquirerGateway {
  return {
    async createPayment(input) {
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
    },
    async verifyCallback(rawBody, headers) {
      const fields = new URLSearchParams(rawBody);
      const signature = headers["x-cmi-signature"];
      return {
        valid: verifyHash(rawBody, typeof signature === "string" ? signature : undefined),
        orderRef: fields.get("oid") ?? "",
        // Unverified fields never report payment success. Do not trust them or persist transitions.
        status: "pending",
        acquirerTxnId: fields.get("TransId"),
        raw: rawBody,
      };
    },
    async refund(input) {
      assertPositiveMinor(input.amountMinor);
      // TODO: integrate the acquirer's refund API; this is a synthetic acknowledgement only.
      return { status: "pending", acquirerRef: `mock-refund:${input.orderRef}` };
    },
  };
}
