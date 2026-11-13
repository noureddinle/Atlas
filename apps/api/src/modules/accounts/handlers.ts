import {
  type AccountListResponse,
  type AccountParams,
  type AccountResponse,
  type AuthenticatedMutationHeaders,
  type CreateAccountBody,
  type EmptyBody,
  IDEMPOTENCY_KEY_HEADER,
  type ListAccountsQuery,
  type MerchantParams,
} from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { AccountsService } from "./service.js";

export function createAccountsHandlers(service: AccountsService) {
  async function create(
    request: FastifyRequest<{
      Params: MerchantParams;
      Body: CreateAccountBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<AccountResponse> {
    const response = await service.create(
      request.auth,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );

    reply.code(201);
    return response;
  }

  async function list(
    request: FastifyRequest<{
      Params: MerchantParams;
      Querystring: ListAccountsQuery;
    }>,
  ): Promise<AccountListResponse> {
    return service.list(request.auth, request.query);
  }

  async function get(request: FastifyRequest<{ Params: AccountParams }>): Promise<AccountResponse> {
    return service.get(request.auth, request.params.accountId);
  }

  async function setDefault(
    request: FastifyRequest<{
      Params: AccountParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<AccountResponse> {
    return service.setDefault(
      request.auth,
      request.params.accountId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function disable(
    request: FastifyRequest<{
      Params: AccountParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<AccountResponse> {
    return service.disable(
      request.auth,
      request.params.accountId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return { create, list, get, setDefault, disable };
}

export type AccountsHandlers = ReturnType<typeof createAccountsHandlers>;
