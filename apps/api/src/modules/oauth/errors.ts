import type { OauthErrorCode, OauthErrorResponse } from "@atlas/contract";
import { AppError } from "@atlas/shared";
import type { FastifyError, FastifyReply, FastifyRequest } from "fastify";

/** An error the client reads from the token endpoint. The message must be safe to show. */
export class OauthError extends Error {
  constructor(
    readonly code: OauthErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "OauthError";
  }
}

function errorBody(error: OauthErrorCode, error_description: string): OauthErrorResponse {
  return { error, error_description };
}

function hasUnknownGrantType(error: FastifyError, request: FastifyRequest): boolean {
  const { grant_type } = (request.body ?? {}) as { grant_type?: unknown };

  return (
    typeof grant_type === "string" &&
    error.validation?.some((issue) => issue.instancePath === "/grant_type") === true
  );
}

/** Replaces the usual API errors with the ones OAuth clients understand. */
export function oauthErrorHandler(
  error: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  if (error instanceof OauthError) {
    return reply.code(400).send(errorBody(error.code, error.message));
  }

  if (
    error instanceof AppError &&
    (error.code === "rate_limited" || error.code === "service_unavailable")
  ) {
    return reply.code(error.statusCode).send(errorBody("temporarily_unavailable", error.message));
  }

  if (hasUnknownGrantType(error, request)) {
    return reply
      .code(400)
      .send(errorBody("unsupported_grant_type", "This grant type is not supported."));
  }

  if (error.statusCode !== undefined && error.statusCode >= 400 && error.statusCode < 500) {
    return reply
      .code(400)
      .send(errorBody("invalid_request", "A parameter is missing, repeated or invalid."));
  }

  request.log.error({ errorType: error.name }, "OAuth request failed");
  return reply.code(500).send(errorBody("server_error", "Internal server error."));
}
