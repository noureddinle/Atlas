import { z } from "zod";
import { errorResponseSchema } from "./errors.js";

export const AcknowledgedResponseSchema = z.strictObject({ accepted: z.literal(true) });
export type AcknowledgedResponse = z.infer<typeof AcknowledgedResponseSchema>;

export const DeletedResponseSchema = z.strictObject({ deleted: z.literal(true) });
export type DeletedResponse = z.infer<typeof DeletedResponseSchema>;

export const EmptyBodySchema = z.strictObject({});
export type EmptyBody = z.infer<typeof EmptyBodySchema>;

export const requestErrorResponses = {
  400: errorResponseSchema("validation_error"),
  413: errorResponseSchema("validation_error"),
  415: errorResponseSchema("validation_error"),
  429: errorResponseSchema("rate_limited"),
  500: errorResponseSchema("internal_error"),
  503: errorResponseSchema("service_unavailable"),
};
export const authenticatedErrorResponses = {
  ...requestErrorResponses,
  401: errorResponseSchema("unauthorized"),
  403: errorResponseSchema("forbidden"),
  404: errorResponseSchema("not_found"),
};
export const conflictErrorResponses = {
  409: z.union([errorResponseSchema("conflict"), errorResponseSchema("idempotency_conflict")]),
};
export const gatewayErrorResponses = { 502: errorResponseSchema("gateway_error") };
