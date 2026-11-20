import {
  type AuthenticatedMutationHeaders,
  type CheckoutOriginListResponse,
  type CheckoutOriginParams,
  type CheckoutOriginResponse,
  type CheckoutSessionListResponse,
  type CheckoutSessionParams,
  type CheckoutSessionResponse,
  type CreateCheckoutOriginBody,
  type CreateCheckoutSessionBody,
  type CreateCheckoutSessionResponse,
  type EmptyBody,
  IDEMPOTENCY_KEY_HEADER,
  type ListCheckoutOriginsQuery,
  type MerchantModeParams,
  type PaginationQuery,
  type PayCheckoutBody,
  type PayCheckoutResponse,
  type PublicCheckoutParams,
  type PublicCheckoutSessionResponse,
  type PublicCheckoutStreamEvent,
  type PublicMutationHeaders,
  type UpdateCheckoutOriginBody,
} from "@atlas/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import { sendSseEvents } from "../../http/sse/index.js";
import type { CheckoutService } from "./service.js";

export function createCheckoutHandlers(service: CheckoutService, shutdownSignal?: AbortSignal) {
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
  async function publicStream(
    request: FastifyRequest<{ Params: PublicCheckoutParams }>,
    reply: FastifyReply,
  ): Promise<void> {
    reply.header("Cache-Control", "no-store");
    reply.header("Referrer-Policy", "no-referrer");

    return sendSseEvents<PublicCheckoutStreamEvent>(request, reply, {
      open: (signal) =>
        service.publicStream(request.auth ?? null, request.params.checkoutToken, signal),
      failure: {
        type: "checkout.stream.error",
        data: { code: "stream_unavailable" },
      },
      shutdownSignal,
    });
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
  async function createOrigin(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Body: CreateCheckoutOriginBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<CheckoutOriginResponse> {
    const response = await service.createOrigin(
      request.auth,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );

    reply.code(201);
    return response;
  }

  async function listOrigins(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Querystring: ListCheckoutOriginsQuery;
    }>,
  ): Promise<CheckoutOriginListResponse> {
    return service.listOrigins(request.auth, request.query);
  }

  async function getOrigin(
    request: FastifyRequest<{
      Params: CheckoutOriginParams;
    }>,
  ): Promise<CheckoutOriginResponse> {
    return service.getOrigin(request.auth, request.params.checkoutOriginId);
  }

  async function updateOrigin(
    request: FastifyRequest<{
      Params: CheckoutOriginParams;
      Body: UpdateCheckoutOriginBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<CheckoutOriginResponse> {
    return service.updateOrigin(
      request.auth,
      request.params.checkoutOriginId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }
  return {
    create,
    list,
    get,
    expire,
    publicGet,
    publicStream,
    pay,
    createOrigin,
    listOrigins,
    getOrigin,
    updateOrigin,
  };
}

export type CheckoutHandlers = ReturnType<typeof createCheckoutHandlers>;
