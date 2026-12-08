import {
  type AuthenticatedMutationHeaders,
  type EmptyBody,
  IDEMPOTENCY_KEY_HEADER,
  type MerchantParams,
  type PaginationQuery,
  type PayoutListResponse,
  type PayoutParams,
  type PayoutQuoteQuery,
  type PayoutQuoteResponse,
  type PayoutResponse,
  type PayoutStreamEvent,
  type RequestPayoutHttpBody,
} from "@atlas/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import { sendSseEvents } from "../../http/sse/index.js";
import type { PayoutsService } from "./service.js";

export function createPayoutsHandlers(service: PayoutsService, shutdownSignal?: AbortSignal) {
  async function quote(
    request: FastifyRequest<{ Params: MerchantParams; Querystring: PayoutQuoteQuery }>,
    reply: FastifyReply,
  ): Promise<PayoutQuoteResponse> {
    reply.header("Cache-Control", "no-store");
    return service.quote(request.auth ?? null, request.query);
  }
  async function request(
    request: FastifyRequest<{
      Params: MerchantParams;
      Body: RequestPayoutHttpBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<PayoutResponse> {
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
    request: FastifyRequest<{ Params: MerchantParams; Querystring: PaginationQuery }>,
    reply: FastifyReply,
  ): Promise<PayoutListResponse> {
    reply.header("Cache-Control", "no-store");
    return service.list(request.auth ?? null, request.query);
  }
  async function get(
    request: FastifyRequest<{ Params: PayoutParams }>,
    reply: FastifyReply,
  ): Promise<PayoutResponse> {
    reply.header("Cache-Control", "no-store");
    return service.get(request.auth ?? null, request.params.payoutId);
  }
  async function cancel(
    request: FastifyRequest<{
      Params: PayoutParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<PayoutResponse> {
    reply.header("Cache-Control", "no-store");
    return service.cancel(
      request.auth ?? null,
      request.params.payoutId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }
  async function stream(
    request: FastifyRequest<{ Params: PayoutParams }>,
    reply: FastifyReply,
  ): Promise<void> {
    return sendSseEvents<PayoutStreamEvent>(request, reply, {
      open: (signal) => service.stream(request.auth ?? null, request.params.payoutId, signal),
      failure: { type: "payout.stream.error", data: { code: "stream_unavailable" } },
      shutdownSignal,
    });
  }

  return { quote, request, list, get, cancel, stream };
}

export type PayoutsHandlers = ReturnType<typeof createPayoutsHandlers>;
