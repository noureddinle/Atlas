import {
  type AccountVerificationCollectionParams,
  type AccountVerificationListResponse,
  type AccountVerificationParams,
  type AccountVerificationResponse,
  type AuthenticatedMutationHeaders,
  IDEMPOTENCY_KEY_HEADER,
  type PaginationQuery,
  type StartAccountVerificationBody,
} from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { VerificationsService } from "./service.js";

export function createVerificationsHandlers(service: VerificationsService) {
  async function start(
    request: FastifyRequest<{
      Params: AccountVerificationCollectionParams;
      Body: StartAccountVerificationBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<AccountVerificationResponse> {
    const response = await service.start(
      request.auth,
      request.params.accountId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );

    reply.code(201);
    return response;
  }

  async function list(
    request: FastifyRequest<{
      Params: AccountVerificationCollectionParams;
      Querystring: PaginationQuery;
    }>,
  ): Promise<AccountVerificationListResponse> {
    return service.list(request.auth, request.params.accountId, request.query);
  }

  async function get(
    request: FastifyRequest<{
      Params: AccountVerificationParams;
    }>,
  ): Promise<AccountVerificationResponse> {
    return service.get(request.auth, request.params.accountId, request.params.verificationId);
  }

  return { start, list, get };
}

export type VerificationsHandlers = ReturnType<typeof createVerificationsHandlers>;
