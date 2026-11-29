import {
  type AccountApplicationListResponse,
  type AccountApplicationParams,
  type AccountApplicationResponse,
  type AuthenticatedMutationHeaders,
  type CreateAccountApplicationBody,
  type EmptyBody,
  IDEMPOTENCY_KEY_HEADER,
  type ListAccountApplicationsQuery,
  type MerchantParams,
  type UpdateAccountApplicationBody,
} from "@atlas/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { AccountApplicationsService } from "./service.js";

type Mutation<Params, Body> = FastifyRequest<{
  Params: Params;
  Body: Body;
  Headers: AuthenticatedMutationHeaders;
}>;

export function createAccountApplicationsHandlers(service: AccountApplicationsService) {
  async function create(
    request: Mutation<MerchantParams, CreateAccountApplicationBody>,
    reply: FastifyReply,
  ): Promise<AccountApplicationResponse> {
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
    request: FastifyRequest<{ Params: MerchantParams; Querystring: ListAccountApplicationsQuery }>,
    reply: FastifyReply,
  ): Promise<AccountApplicationListResponse> {
    reply.header("Cache-Control", "no-store");
    return service.list(request.auth ?? null, request.query);
  }

  async function get(
    request: FastifyRequest<{ Params: AccountApplicationParams }>,
    reply: FastifyReply,
  ): Promise<AccountApplicationResponse> {
    reply.header("Cache-Control", "no-store");
    return service.get(request.auth ?? null, request.params.applicationId);
  }

  async function update(
    request: Mutation<AccountApplicationParams, UpdateAccountApplicationBody>,
    reply: FastifyReply,
  ): Promise<AccountApplicationResponse> {
    reply.header("Cache-Control", "no-store");
    return service.update(
      request.auth ?? null,
      request.params.applicationId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function submit(
    request: Mutation<AccountApplicationParams, EmptyBody>,
    reply: FastifyReply,
  ): Promise<AccountApplicationResponse> {
    reply.header("Cache-Control", "no-store");
    return service.submit(
      request.auth ?? null,
      request.params.applicationId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return { create, list, get, update, submit };
}
