import { type Static, Type } from "@sinclair/typebox";
import { errorStatusCodes } from "@software/shared/errors";

export const apiErrorStatusCodes = {
  ...errorStatusCodes,
  internal_error: 500,
  database_unavailable: 503,
} as const;
export type ApiErrorCode = keyof typeof apiErrorStatusCodes;
export const ApiErrorCodeSchema = Type.Union(
  (Object.keys(apiErrorStatusCodes) as ApiErrorCode[]).map((code) => Type.Literal(code)),
);
export const ApiErrorResponseSchema = Type.Object(
  {
    error: Type.Object(
      { code: ApiErrorCodeSchema, message: Type.String() },
      { additionalProperties: false },
    ),
  },
  { additionalProperties: false },
);
export type ApiErrorResponse = Static<typeof ApiErrorResponseSchema>;

/** Select a stable code for an endpoint's response schema. */
export function errorResponseSchema<const Code extends ApiErrorCode>(code: Code) {
  return Type.Object(
    {
      error: Type.Object(
        { code: Type.Literal(code), message: Type.String() },
        { additionalProperties: false },
      ),
    },
    { additionalProperties: false },
  );
}
