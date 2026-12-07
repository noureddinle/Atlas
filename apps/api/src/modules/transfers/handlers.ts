import {
  type AuthenticatedMutationHeaders,
  type CreateTransferRequestBody,
  type EmptyBody,
  IDEMPOTENCY_KEY_HEADER,
  type ListTransfersQuery,
  type MerchantParams,
  type TransferListResponse,
  type TransferParams,
  type TransferResponse,
} from "@atlas/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { TransfersService } from "./service.js";

export function createTransfersHandlers(service: TransfersService) {
  async function create(
    request: FastifyRequest<{
      Params: MerchantParams;
      Body: CreateTransferRequestBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<TransferResponse> {
    reply.header("Cache-Control", "no-store");
    const { chatAction, ...body } = request.body;
    const response = await service.create(
      request.auth ?? null,
      body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
      chatAction,
    );
    reply.code(201);
    return response;
  }

  async function list(
    request: FastifyRequest<{ Params: MerchantParams; Querystring: ListTransfersQuery }>,
    reply: FastifyReply,
  ): Promise<TransferListResponse> {
    reply.header("Cache-Control", "no-store");
    return service.list(request.auth ?? null, request.query);
  }

  async function get(
    request: FastifyRequest<{ Params: TransferParams }>,
    reply: FastifyReply,
  ): Promise<TransferResponse> {
    reply.header("Cache-Control", "no-store");
    return service.get(request.auth ?? null, request.params.transferId);
  }

  async function cancel(
    request: FastifyRequest<{
      Params: TransferParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<TransferResponse> {
    reply.header("Cache-Control", "no-store");
    return service.cancel(
      request.auth ?? null,
      request.params.transferId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return { create, list, get, cancel };
}
