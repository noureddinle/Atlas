import type { ApiErrorCode, ApiErrorResponse } from "@software/contract/common";
import { AppError } from "@software/shared/errors";
import type { FastifyError, FastifyReply, FastifyRequest } from "fastify";

export function errorResponse(code: ApiErrorCode, message: string): ApiErrorResponse {
  return { error: { code, message } };
}

export function apiErrorHandler(error: FastifyError, request: FastifyRequest, reply: FastifyReply) {
  if (error instanceof AppError)
    return reply.code(error.statusCode).send(errorResponse(error.code, error.message));
  if (error.validation || (error.statusCode && error.statusCode >= 400 && error.statusCode < 500)) {
    return reply
      .code(error.statusCode ?? 400)
      .send(errorResponse("validation_error", "Request validation failed"));
  }
  request.log.error({ errorType: error.name }, "Request failed");
  return reply.code(500).send(errorResponse("internal_error", "Internal server error"));
}
