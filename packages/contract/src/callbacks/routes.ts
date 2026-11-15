import { errorResponseSchema } from "../common/errors.js";
import type { ContractGroup } from "../common/http.js";
import {
  AcknowledgedResponseSchema,
  gatewayErrorResponses,
  requestErrorResponses,
} from "../common/responses.js";
import { PaymentCallbackParamsSchema } from "./requests.js";

export const paymentCallbacksContract = {
  receive: {
    method: "POST",
    url: "/v1/callbacks/payments/:paymentId",

    config: {
      access: { kind: "public" },
    },

    schema: {
      operationId: "receivePaymentCallback",
      tags: ["Payment callbacks"],
      summary: "Receive a signed payment-provider callback",
      security: [],
      params: PaymentCallbackParamsSchema,

      response: {
        202: AcknowledgedResponseSchema,
        ...requestErrorResponses,
        401: errorResponseSchema("unauthorized"),
        404: errorResponseSchema("not_found"),
        409: errorResponseSchema("conflict"),
        ...gatewayErrorResponses,
      },
    },
  },
} satisfies ContractGroup;
