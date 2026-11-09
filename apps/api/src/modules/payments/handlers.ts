import {
  type AuthenticatedMutationHeaders,
  type CreatePaymentBody,
  IDEMPOTENCY_KEY_HEADER,
  type MerchantModeParams,
  type PaginationQuery,
  type PaymentEventListResponse,
  type PaymentListResponse,
  type PaymentParams,
  type PaymentResponse,
} from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { PaymentsService } from "./service.js";

export function createPaymentsHandlers(service: PaymentsService) {
  async function create(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Body: CreatePaymentBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<PaymentResponse> {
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
      Params: MerchantModeParams;
      Querystring: PaginationQuery;
    }>,
  ): Promise<PaymentListResponse> {
    return service.list(request.auth, request.query);
  }

  async function get(
    request: FastifyRequest<{
      Params: PaymentParams;
    }>,
  ): Promise<PaymentResponse> {
    return service.get(request.auth, request.params.paymentId);
  }

  async function events(
    request: FastifyRequest<{
      Params: PaymentParams;
      Querystring: PaginationQuery;
    }>,
  ): Promise<PaymentEventListResponse> {
    return service.events(
      request.auth,
      request.params.paymentId,
      request.query,
    );
  }

  return { create, list, get, events };
}

export type PaymentsHandlers = ReturnType<
  typeof createPaymentsHandlers
>;