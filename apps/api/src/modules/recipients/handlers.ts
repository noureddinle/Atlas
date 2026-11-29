import {
  type AuthenticatedMutationHeaders,
  type ConfirmRecipientBody,
  type CreateRecipientBody,
  type EmptyBody,
  IDEMPOTENCY_KEY_HEADER,
  type ListRecipientsQuery,
  type MerchantParams,
  type RecipientConfirmationChallengeResponse,
  type RecipientListResponse,
  type RecipientParams,
  type RecipientResponse,
} from "@atlas/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { RecipientsService } from "./service.js";

type Mutation<Params, Body> = FastifyRequest<{
  Params: Params;
  Body: Body;
  Headers: AuthenticatedMutationHeaders;
}>;

export function createRecipientsHandlers(service: RecipientsService) {
  async function create(
    request: Mutation<MerchantParams, CreateRecipientBody>,
    reply: FastifyReply,
  ): Promise<RecipientResponse> {
    reply.header("Cache-Control", "no-store");
    const response = await service.create(
      request.auth ?? null,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
    reply.code(201);
    return response;
  }

  async function list(
    request: FastifyRequest<{ Params: MerchantParams; Querystring: ListRecipientsQuery }>,
    reply: FastifyReply,
  ): Promise<RecipientListResponse> {
    reply.header("Cache-Control", "no-store");
    return service.list(request.auth ?? null, request.query);
  }

  async function get(
    request: FastifyRequest<{ Params: RecipientParams }>,
    reply: FastifyReply,
  ): Promise<RecipientResponse> {
    reply.header("Cache-Control", "no-store");
    return service.get(request.auth ?? null, request.params.recipientId);
  }

  async function startConfirmation(
    request: Mutation<RecipientParams, EmptyBody>,
    reply: FastifyReply,
  ): Promise<RecipientConfirmationChallengeResponse> {
    // The response carries a single-use credential.
    reply.header("Cache-Control", "no-store");
    const response = await service.startConfirmation(
      request.auth ?? null,
      request.params.recipientId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
    reply.code(201);
    return response;
  }

  async function confirm(
    request: Mutation<RecipientParams, ConfirmRecipientBody>,
    reply: FastifyReply,
  ): Promise<RecipientResponse> {
    reply.header("Cache-Control", "no-store");
    return service.confirm(
      request.auth ?? null,
      request.params.recipientId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function disable(
    request: Mutation<RecipientParams, EmptyBody>,
    reply: FastifyReply,
  ): Promise<RecipientResponse> {
    reply.header("Cache-Control", "no-store");
    return service.disable(
      request.auth ?? null,
      request.params.recipientId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return { create, list, get, startConfirmation, confirm, disable };
}
