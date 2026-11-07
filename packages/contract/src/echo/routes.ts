import { errorResponseSchema } from "../common/errors.js";
import { IdempotencyHeadersSchema } from "../common/headers.js";
import { EchoBodySchema, EchoResponseSchema } from "./dto.js";

export const echoContract = {
  method: "POST",
  url: "/v1/_echo",
  schema: {
    headers: IdempotencyHeadersSchema,
    body: EchoBodySchema,
    response: {
      200: EchoResponseSchema,
      400: errorResponseSchema("validation_error"),
      413: errorResponseSchema("validation_error"),
      415: errorResponseSchema("validation_error"),
      500: errorResponseSchema("internal_error"),
    },
  },
} as const;
