import {
  type AuthenticatedMutationHeaders,
  type EmptyBody,
  IDEMPOTENCY_KEY_HEADER,
  type ListRefundsQuery,
  type MerchantModeParams,
  type RefundListResponse,
  type RefundParams,
  type RefundResponse,
  type RequestRefundBody,
} from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { RefundsService } from "./service.js";

export function createRefundsHandlers(service: RefundsService) {
  async function request(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Body: RequestRefundBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<RefundResponse> {
    reply.header("Cache-Control", "no-store");
    const response = await service.request(
      request.auth ?? null,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
    reply.code(201);
    return response;
  }
  async function list(
    request: FastifyRequest<{ Params: MerchantModeParams; Querystring: ListRefundsQuery }>,
    reply: FastifyReply,
  ): Promise<RefundListResponse> {
    reply.header("Cache-Control", "no-store");
    return service.list(request.auth ?? null, request.query);
  }
  async function get(
    request: FastifyRequest<{ Params: RefundParams }>,
    reply: FastifyReply,
  ): Promise<RefundResponse> {
    reply.header("Cache-Control", "no-store");
    return service.get(request.auth ?? null, request.params.refundId);
  }
  async function cancel(
    request: FastifyRequest<{
      Params: RefundParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<RefundResponse> {
    reply.header("Cache-Control", "no-store");
    return service.cancel(
      request.auth ?? null,
      request.params.refundId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }
  return { request, list, get, cancel };
}

export type RefundsHandlers = ReturnType<typeof createRefundsHandlers>;
