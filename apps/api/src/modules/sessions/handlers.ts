import {
  type AcknowledgedResponse,
  type AuthenticatedMutationHeaders,
  type EmptyBody,
  IDEMPOTENCY_KEY_HEADER,
  type PaginationQuery,
  type SessionListResponse,
  type SessionParams,
} from "@software/contract";
import type {
  FastifyReply,
  FastifyRequest,
} from "fastify";
import {
  authenticateSession,
  type SessionAuthenticator,
} from "../auth/authentication.js";
import type { SessionsService } from "./service.js";

export function createSessionsHandlers(
  service: SessionsService,
  auth: SessionAuthenticator,
) {
  async function list(
    request: FastifyRequest<{
      Querystring: PaginationQuery;
    }>,
    reply: FastifyReply,
  ): Promise<SessionListResponse> {
    const identity = await authenticateSession(
      auth,
      request,
      reply,
    );

    return service.list(identity.user.id, request.query);
  }

  async function revoke(
    request: FastifyRequest<{
      Params: SessionParams;
      Headers: AuthenticatedMutationHeaders;
      Body: EmptyBody;
    }>,
    reply: FastifyReply,
  ): Promise<AcknowledgedResponse> {
    const identity = await authenticateSession(
      auth,
      request,
      reply,
    );

    const response = await service.revoke(
      identity.user.id,
      request.params.sessionId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );

    reply.code(202);
    return response;
  }

  return { list, revoke };
}

export type SessionsHandlers =
  ReturnType<typeof createSessionsHandlers>;