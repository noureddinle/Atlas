import {
  type AuthenticatedMutationHeaders,
  type CreateTaxRateBody,
  IDEMPOTENCY_KEY_HEADER,
  type ListTaxRatesQuery,
  type MerchantModeParams,
  type TaxRateListResponse,
  type TaxRateParams,
  type TaxRateResponse,
  type UpdateTaxRateBody,
} from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { TaxRatesService } from "./service.js";

export function createTaxRatesHandlers(service: TaxRatesService) {
  async function create(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Body: CreateTaxRateBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<TaxRateResponse> {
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
      Querystring: ListTaxRatesQuery;
    }>,
  ): Promise<TaxRateListResponse> {
    return service.list(request.auth, request.query);
  }

  async function get(
    request: FastifyRequest<{
      Params: TaxRateParams;
    }>,
  ): Promise<TaxRateResponse> {
    return service.get(request.auth, request.params.taxRateId);
  }

  async function update(
    request: FastifyRequest<{
      Params: TaxRateParams;
      Body: UpdateTaxRateBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<TaxRateResponse> {
    return service.update(
      request.auth,
      request.params.taxRateId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return { create, list, get, update };
}

export type TaxRatesHandlers = ReturnType<
  typeof createTaxRatesHandlers
>;