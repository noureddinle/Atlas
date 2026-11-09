import {
  type AuthenticatedMutationHeaders,
  type CheckoutSessionListResponse,
  type CheckoutSessionParams,
  type CheckoutSessionResponse,
  type CreateCheckoutSessionBody,
  type CreateCheckoutSessionResponse,
  type EmptyBody,
  IDEMPOTENCY_KEY_HEADER,
  type MerchantModeParams,
  type PaginationQuery,
  type PayCheckoutBody,
  type PayCheckoutResponse,
  type PublicCheckoutParams,
  type PublicCheckoutSessionResponse,
  type PublicMutationHeaders,
} from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { CheckoutService } from "./service.js";

export function createCheckoutHandlers(service: CheckoutService) {
  async function create(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Body: CreateCheckoutSessionBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<CreateCheckoutSessionResponse> {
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
    request: FastifyRequest<{ Params: MerchantModeParams; Querystring: PaginationQuery }>,
    reply: FastifyReply,
  ): Promise<CheckoutSessionListResponse> {
    reply.header("Cache-Control", "no-store");
    return service.list(request.auth ?? null, request.query);
  }
  async function get(
    request: FastifyRequest<{ Params: CheckoutSessionParams }>,
    reply: FastifyReply,
  ): Promise<CheckoutSessionResponse> {
    reply.header("Cache-Control", "no-store");
    return service.get(request.auth ?? null, request.params.checkoutSessionId);
  }
  async function expire(
    request: FastifyRequest<{
      Params: CheckoutSessionParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<CheckoutSessionResponse> {
    reply.header("Cache-Control", "no-store");
    return service.expire(
      request.auth ?? null,
      request.params.checkoutSessionId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }
  async function publicGet(
    request: FastifyRequest<{ Params: PublicCheckoutParams }>,
    reply: FastifyReply,
  ): Promise<PublicCheckoutSessionResponse> {
    reply.header("Cache-Control", "no-store");
    reply.header("Referrer-Policy", "no-referrer");
    return service.publicGet(request.auth ?? null, request.params.checkoutToken);
  }
  async function pay(
    request: FastifyRequest<{
      Params: PublicCheckoutParams;
      Body: PayCheckoutBody;
      Headers: PublicMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<PayCheckoutResponse> {
    reply.header("Cache-Control", "no-store");
    reply.header("Referrer-Policy", "no-referrer");
    return service.pay(
      request.auth ?? null,
      request.params.checkoutToken,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }
  return { create, list, get, expire, publicGet, pay };
}

export type CheckoutHandlers = ReturnType<typeof createCheckoutHandlers>;
