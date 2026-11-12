import type {
  AuthenticatedMutationHeaders,
  CheckoutOriginListResponse,
  CheckoutOriginParams,
  CheckoutOriginResponse,
  CreateCheckoutOriginBody,
  ListCheckoutOriginsQuery,
  MerchantModeParams,
  UpdateCheckoutOriginBody,
} from "@software/contract";
import { IDEMPOTENCY_KEY_HEADER } from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { CheckoutOriginsService } from "./service.js";

export function createCheckoutOriginsHandlers(service: CheckoutOriginsService) {
  async function create(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Body: CreateCheckoutOriginBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<CheckoutOriginResponse> {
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
      Querystring: ListCheckoutOriginsQuery;
    }>,
  ): Promise<CheckoutOriginListResponse> {
    return service.list(request.auth, request.query);
  }

  async function get(
    request: FastifyRequest<{
      Params: CheckoutOriginParams;
    }>,
  ): Promise<CheckoutOriginResponse> {
    return service.get(request.auth, request.params.checkoutOriginId);
  }

  async function update(
    request: FastifyRequest<{
      Params: CheckoutOriginParams;
      Body: UpdateCheckoutOriginBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<CheckoutOriginResponse> {
    return service.update(
      request.auth,
      request.params.checkoutOriginId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return { create, list, get, update };
}

export type CheckoutOriginsHandlers = ReturnType<typeof createCheckoutOriginsHandlers>;
