import type {
  AuthenticatedMutationHeaders,
  ChangePriceStatusBody,
  CreatePriceBody,
  ListPricesQuery,
  PriceListResponse,
  PriceParams,
  PriceResponse,
  ProductParams,
  UpdatePriceBody,
} from "@software/contract";
import { IDEMPOTENCY_KEY_HEADER } from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { PricesService } from "./service.js";

export function createPricesHandlers(service: PricesService) {
  async function create(
    request: FastifyRequest<{
      Params: ProductParams;
      Body: CreatePriceBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<PriceResponse> {
    const response = await service.create(
      request.auth,
      request.params.productId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );

    reply.code(201);
    return response;
  }

  async function list(
    request: FastifyRequest<{
      Params: ProductParams;
      Querystring: ListPricesQuery;
    }>,
  ): Promise<PriceListResponse> {
    return service.list(
      request.auth,
      request.params.productId,
      request.query,
    );
  }

  async function get(
    request: FastifyRequest<{
      Params: PriceParams;
    }>,
  ): Promise<PriceResponse> {
    return service.get(
      request.auth,
      request.params.productId,
      request.params.priceId,
    );
  }

  async function update(
    request: FastifyRequest<{
      Params: PriceParams;
      Body: UpdatePriceBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<PriceResponse> {
    return service.update(
      request.auth,
      request.params.productId,
      request.params.priceId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function changeStatus(
    request: FastifyRequest<{
      Params: PriceParams;
      Body: ChangePriceStatusBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<PriceResponse> {
    return service.changeStatus(
      request.auth,
      request.params.productId,
      request.params.priceId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return { create, list, get, update, changeStatus };
}

export type PricesHandlers = ReturnType<typeof createPricesHandlers>;