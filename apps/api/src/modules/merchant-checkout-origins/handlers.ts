import { IDEMPOTENCY_KEY_HEADER } from "@software/contract";
import type {
  AuthenticatedMutationHeaders,
  CreateMerchantCheckoutOriginBody,
  ListMerchantCheckoutOriginsQuery,
  MerchantCheckoutOriginListResponse,
  MerchantCheckoutOriginParams,
  MerchantCheckoutOriginResponse,
  MerchantModeParams,
  UpdateMerchantCheckoutOriginBody,
} from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { MerchantCheckoutOriginsService } from "./service.js";

export function createMerchantCheckoutOriginsHandlers(
  service: MerchantCheckoutOriginsService,
) {
  async function create(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Body: CreateMerchantCheckoutOriginBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<MerchantCheckoutOriginResponse> {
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
      Querystring: ListMerchantCheckoutOriginsQuery;
    }>,
  ): Promise<MerchantCheckoutOriginListResponse> {
    return service.list(request.auth, request.query);
  }

  async function get(
    request: FastifyRequest<{
      Params: MerchantCheckoutOriginParams;
    }>,
  ): Promise<MerchantCheckoutOriginResponse> {
    return service.get(request.auth, request.params.checkoutOriginId);
  }

  async function update(
    request: FastifyRequest<{
      Params: MerchantCheckoutOriginParams;
      Body: UpdateMerchantCheckoutOriginBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<MerchantCheckoutOriginResponse> {
    return service.update(
      request.auth,
      request.params.checkoutOriginId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return { create, list, get, update };
}

export type MerchantCheckoutOriginsHandlers = ReturnType<
  typeof createMerchantCheckoutOriginsHandlers
>;