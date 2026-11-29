import {
  type AccountBalanceResponse,
  type AccountListResponse,
  type AccountParams,
  type AccountResponse,
  type AuthenticatedMutationHeaders,
  type CreatePotAccountBody,
  type EmptyBody,
  IDEMPOTENCY_KEY_HEADER,
  type ListAccountsQuery,
  type MerchantParams,
  type UpdatePotAccountBody,
} from "@atlas/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { AccountsService } from "./service.js";

export function createAccountsHandlers(service: AccountsService) {
  async function list(
    request: FastifyRequest<{ Params: MerchantParams; Querystring: ListAccountsQuery }>,
    reply: FastifyReply,
  ): Promise<AccountListResponse> {
    reply.header("Cache-Control", "no-store");
    return service.list(request.auth ?? null, request.query);
  }

  async function get(
    request: FastifyRequest<{ Params: AccountParams }>,
    reply: FastifyReply,
  ): Promise<AccountResponse> {
    reply.header("Cache-Control", "no-store");
    return service.get(request.auth ?? null, request.params.accountId);
  }

  async function balance(
    request: FastifyRequest<{ Params: AccountParams }>,
    reply: FastifyReply,
  ): Promise<AccountBalanceResponse> {
    reply.header("Cache-Control", "no-store");
    return service.balance(request.auth ?? null, request.params.accountId);
  }

  async function createPot(
    request: FastifyRequest<{
      Params: MerchantParams;
      Body: CreatePotAccountBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<AccountResponse> {
    reply.header("Cache-Control", "no-store");
    const response = await service.createPot(
      request.auth ?? null,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
    reply.code(201);
    return response;
  }

  async function updatePot(
    request: FastifyRequest<{
      Params: AccountParams;
      Body: UpdatePotAccountBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<AccountResponse> {
    reply.header("Cache-Control", "no-store");
    return service.updatePot(
      request.auth ?? null,
      request.params.accountId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function closePot(
    request: FastifyRequest<{
      Params: AccountParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<AccountResponse> {
    reply.header("Cache-Control", "no-store");
    return service.closePot(
      request.auth ?? null,
      request.params.accountId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return { list, get, balance, createPot, updatePot, closePot };
}
