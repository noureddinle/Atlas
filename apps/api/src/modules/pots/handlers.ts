import {
  type AuthenticatedMutationHeaders,
  type CreatePotBody,
  type CreatePotTransferBody,
  type EmptyBody,
  IDEMPOTENCY_KEY_HEADER,
  type ListPotsQuery,
  type ListPotTransfersQuery,
  type MerchantParams,
  type PotBalanceResponse,
  type PotListResponse,
  type PotParams,
  type PotResponse,
  type PotTransferListResponse,
  type PotTransferParams,
  type PotTransferResponse,
  type UpdatePotBody,
} from "@atlas/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { PotsService } from "./service.js";

export function createPotsHandlers(service: PotsService) {
  async function create(
    request: FastifyRequest<{
      Params: MerchantParams;
      Body: CreatePotBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<PotResponse> {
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
    request: FastifyRequest<{
      Params: MerchantParams;
      Querystring: ListPotsQuery;
    }>,
    reply: FastifyReply,
  ): Promise<PotListResponse> {
    reply.header("Cache-Control", "no-store");
    return service.list(request.auth ?? null, request.query);
  }

  async function get(
    request: FastifyRequest<{ Params: PotParams }>,
    reply: FastifyReply,
  ): Promise<PotResponse> {
    reply.header("Cache-Control", "no-store");
    return service.get(request.auth ?? null, request.params.potId);
  }

  async function balance(
    request: FastifyRequest<{ Params: PotParams }>,
    reply: FastifyReply,
  ): Promise<PotBalanceResponse> {
    reply.header("Cache-Control", "no-store");
    return service.balance(request.auth ?? null, request.params.potId);
  }

  async function update(
    request: FastifyRequest<{
      Params: PotParams;
      Body: UpdatePotBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<PotResponse> {
    reply.header("Cache-Control", "no-store");

    return service.update(
      request.auth ?? null,
      request.params.potId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function close(
    request: FastifyRequest<{
      Params: PotParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<PotResponse> {
    reply.header("Cache-Control", "no-store");

    return service.close(
      request.auth ?? null,
      request.params.potId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function createTransfer(
    request: FastifyRequest<{
      Params: PotParams;
      Body: CreatePotTransferBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<PotTransferResponse> {
    reply.header("Cache-Control", "no-store");

    const response = await service.createTransfer(
      request.auth ?? null,
      request.params.potId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );

    reply.code(201);
    return response;
  }

  async function listTransfers(
    request: FastifyRequest<{
      Params: PotParams;
      Querystring: ListPotTransfersQuery;
    }>,
    reply: FastifyReply,
  ): Promise<PotTransferListResponse> {
    reply.header("Cache-Control", "no-store");

    return service.listTransfers(
      request.auth ?? null,
      request.params.potId,
      request.query,
    );
  }

  async function getTransfer(
    request: FastifyRequest<{ Params: PotTransferParams }>,
    reply: FastifyReply,
  ): Promise<PotTransferResponse> {
    reply.header("Cache-Control", "no-store");

    return service.getTransfer(
      request.auth ?? null,
      request.params.potId,
      request.params.transferId,
    );
  }

  async function cancelTransfer(
    request: FastifyRequest<{
      Params: PotTransferParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<PotTransferResponse> {
    reply.header("Cache-Control", "no-store");

    return service.cancelTransfer(
      request.auth ?? null,
      request.params.potId,
      request.params.transferId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return {
    create,
    list,
    get,
    balance,
    update,
    close,
    createTransfer,
    listTransfers,
    getTransfer,
    cancelTransfer,
  };
}

export type PotsHandlers = ReturnType<typeof createPotsHandlers>;