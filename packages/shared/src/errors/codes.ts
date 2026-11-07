export const errorStatusCodes = {
  validation_error: 400,
  idempotency_conflict: 409,
  not_found: 404,
  gateway_error: 502,
  unauthorized: 401,
} as const;

export type ErrorCode = keyof typeof errorStatusCodes;
