import type {
  AuthenticatedMutationHeaders,
  ChangeProductStatusBody,
  CreateProductBody,
  ListProductsQuery,
  MerchantModeParams,
  ProductListResponse,
  ProductParams,
  ProductResponse,
  UpdateProductBody,
} from "@software/contract";
import { IDEMPOTENCY_KEY_HEADER } from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { ProductsService } from "./service.js";

export function createProductsHandlers(service: ProductsService) {
  async function create(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Body: CreateProductBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<ProductResponse> {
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
      Querystring: ListProductsQuery;
    }>,
  ): Promise<ProductListResponse> {
    return service.list(request.auth, request.query);
  }

  async function get(
    request: FastifyRequest<{
      Params: ProductParams;
    }>,
  ): Promise<ProductResponse> {
    return service.get(request.auth, request.params.productId);
  }

  async function update(
    request: FastifyRequest<{
      Params: ProductParams;
      Body: UpdateProductBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<ProductResponse> {
    return service.update(
      request.auth,
      request.params.productId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function changeStatus(
    request: FastifyRequest<{
      Params: ProductParams;
      Body: ChangeProductStatusBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<ProductResponse> {
    return service.changeStatus(
      request.auth,
      request.params.productId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return { create, list, get, update, changeStatus };
}

export type ProductsHandlers = ReturnType<typeof createProductsHandlers>;