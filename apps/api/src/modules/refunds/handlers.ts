import {
  type AuthenticatedMutationHeaders,
  type EmptyBody,
  IDEMPOTENCY_KEY_HEADER,
  type ListRefundsQuery,
  type MerchantParams,
  type RefundListResponse,
  type RefundParams,
  type RefundResponse,
  type RefundStreamEvent,
  type RequestRefundHttpBody,
} from "@atlas/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import { sendSseEvents } from "../../http/sse/index.js";
import type { RefundsService } from "./service.js";

export function createRefundsHandlers(service: RefundsService, shutdownSignal?: AbortSignal) {
    
  async function request(
    request: FastifyRequest<{
      Params: MerchantParams;
      Body: RequestRefundHttpBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<RefundResponse> {
    reply.header("Cache-Control", "no-store");

    const { chatAction, ...body } = request.body;
    const response = await service.request(
      request.auth ?? null,
      body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
      chatAction,
    );

    reply.code(201);
    return response;
  }
  async function list(
    request: FastifyRequest<{ Params: MerchantParams; Querystring: ListRefundsQuery }>,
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
  async function stream(
    request: FastifyRequest<{ Params: RefundParams }>,
    reply: FastifyReply,
  ): Promise<void> {
    return sendSseEvents<RefundStreamEvent>(request, reply, {
      open: (signal) => service.stream(request.auth ?? null, request.params.refundId, signal),
      failure: { type: "refund.stream.error", data: { code: "stream_unavailable" } },
      shutdownSignal,
    });
  }

  return { request, list, get, cancel, stream };
}

export type RefundsHandlers = ReturnType<typeof createRefundsHandlers>;
