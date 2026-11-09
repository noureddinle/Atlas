import {
  type AcknowledgedResponse,
  type AuthenticatedMutationHeaders,
  type EmptyBody,
  IDEMPOTENCY_KEY_HEADER,
  type PaginationQuery,
  type SessionListResponse,
  type SessionParams,
} from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import { requireSessionPrincipal } from "../../middleware/index.js";
import type { SessionsService } from "./service.js";

export function createSessionsHandlers(service: SessionsService) {
  async function list(
    request: FastifyRequest<{
      Querystring: PaginationQuery;
    }>,
  ): Promise<SessionListResponse> {
    const identity = requireSessionPrincipal(request.auth);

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
    const identity = requireSessionPrincipal(request.auth);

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

export type SessionsHandlers = ReturnType<typeof createSessionsHandlers>;
