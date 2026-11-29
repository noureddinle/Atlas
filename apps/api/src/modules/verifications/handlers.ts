import {
  type AuthenticatedMutationHeaders,
  IDEMPOTENCY_KEY_HEADER,
  type PaginationQuery,
  type RecipientVerificationCollectionParams,
  type RecipientVerificationListResponse,
  type RecipientVerificationParams,
  type RecipientVerificationResponse,
  type StartRecipientVerificationBody,
} from "@atlas/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { VerificationsService } from "./service.js";

export function createVerificationsHandlers(service: VerificationsService) {
  async function start(
    request: FastifyRequest<{
      Params: RecipientVerificationCollectionParams;
      Body: StartRecipientVerificationBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<RecipientVerificationResponse> {
    const response = await service.start(
      request.auth,
      request.params.recipientId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );

    reply.code(201);
    return response;
  }

  async function list(
    request: FastifyRequest<{
      Params: RecipientVerificationCollectionParams;
      Querystring: PaginationQuery;
    }>,
  ): Promise<RecipientVerificationListResponse> {
    return service.list(request.auth, request.params.recipientId, request.query);
  }

  async function get(
    request: FastifyRequest<{
      Params: RecipientVerificationParams;
    }>,
  ): Promise<RecipientVerificationResponse> {
    return service.get(request.auth, request.params.recipientId, request.params.verificationId);
  }

  return { start, list, get };
}

export type VerificationsHandlers = ReturnType<typeof createVerificationsHandlers>;
