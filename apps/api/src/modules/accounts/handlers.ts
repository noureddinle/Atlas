import {
  type AuthenticatedMutationHeaders,
  type BankAccountListResponse,
  type BankAccountParams,
  type BankAccountResponse,
  type CreateBankAccountBody,
  type EmptyBody,
  IDEMPOTENCY_KEY_HEADER,
  type ListBankAccountsQuery,
  type MerchantParams,
} from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { AccountsService } from "./service.js";

export function createAccountsHandlers(
  service: AccountsService,
) {
  async function create(
    request: FastifyRequest<{
      Params: MerchantParams;
      Body: CreateBankAccountBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<BankAccountResponse> {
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
      Querystring: ListBankAccountsQuery;
    }>,
  ): Promise<BankAccountListResponse> {
    return service.list(request.auth, request.query);
  }

  async function get(
    request: FastifyRequest<{ Params: BankAccountParams }>,
  ): Promise<BankAccountResponse> {
    return service.get(
      request.auth,
      request.params.bankAccountId,
    );
  }

  async function setDefault(
    request: FastifyRequest<{
      Params: BankAccountParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<BankAccountResponse> {
    return service.setDefault(
      request.auth,
      request.params.bankAccountId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function disable(
    request: FastifyRequest<{
      Params: BankAccountParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<BankAccountResponse> {
    return service.disable(
      request.auth,
      request.params.bankAccountId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return { create, list, get, setDefault, disable };
}

export type AccountsHandlers = ReturnType<
  typeof createAccountsHandlers
>;