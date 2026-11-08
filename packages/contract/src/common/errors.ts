import { errorStatusCodes } from "@software/shared/errors";
import { z } from "zod";

export const apiErrorStatusCodes = {
  ...errorStatusCodes,
  internal_error: 500,
  database_unavailable: 503,
} as const;
export const ApiErrorCodeSchema = z.enum(
  Object.keys(apiErrorStatusCodes) as (keyof typeof apiErrorStatusCodes)[],
);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;

export const ApiErrorResponseSchema = z.strictObject({
  error: z.strictObject({ code: ApiErrorCodeSchema, message: z.string() }),
});
export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>;

/** Select a stable code for an endpoint's response schema. */
export function errorResponseSchema<const Code extends ApiErrorCode>(code: Code) {
  return z.strictObject({
    error: z.strictObject({ code: z.literal(code), message: z.string() }),
  });
}
