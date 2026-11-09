import {
  type AuthenticatedMutationHeaders,
  type CreatePaymentLinkBody,
  IDEMPOTENCY_KEY_HEADER,
  type MerchantModeParams,
  type OpenPaymentLinkBody,
  type OpenPaymentLinkResponse,
  type PaginationQuery,
  type PaymentLinkListResponse,
  type PaymentLinkParams,
  type PaymentLinkResponse,
  type PublicMutationHeaders,
  type PublicPaymentLinkParams,
  type PublicPaymentLinkResponse,
  type UpdatePaymentLinkBody,
} from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { PaymentLinksService } from "./service.js";

export function createPaymentLinksHandlers(
  service: PaymentLinksService,
) {
  async function create(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Body: CreatePaymentLinkBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<PaymentLinkResponse> {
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
  ): Promise<PaymentLinkListResponse> {
    return service.list(request.auth, request.query);
  }

  async function get(
    request: FastifyRequest<{
      Params: PaymentLinkParams;
    }>,
  ): Promise<PaymentLinkResponse> {
    return service.get(
      request.auth,
      request.params.paymentLinkId,
    );
  }

  async function update(
    request: FastifyRequest<{
      Params: PaymentLinkParams;
      Body: UpdatePaymentLinkBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<PaymentLinkResponse> {
    return service.update(
      request.auth,
      request.params.paymentLinkId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function publicGet(
    request: FastifyRequest<{
      Params: PublicPaymentLinkParams;
    }>,
    reply: FastifyReply,
  ): Promise<PublicPaymentLinkResponse> {
    reply.header("Cache-Control", "no-store");

    return service.publicGet(request.params.slug);
  }

  async function openCheckout(
    request: FastifyRequest<{
      Params: PublicPaymentLinkParams;
      Body: OpenPaymentLinkBody;
      Headers: PublicMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<OpenPaymentLinkResponse> {
    reply.header("Cache-Control", "no-store");

    const response = await service.openCheckout(
      request.params.slug,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );

    reply.code(201);
    return response;
  }

  return { create, list, get, update, publicGet, openCheckout };
}

export type PaymentLinksHandlers = ReturnType<
  typeof createPaymentLinksHandlers
>;