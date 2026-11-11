import {
  IDEMPOTENCY_KEY_HEADER,
  type AuthenticatedMutationHeaders,
  type CreateCustomerBody,
  type CustomerDetailsResponse,
  type CustomerListResponse,
  type CustomerParams,
  type CustomerResponse,
  type EmptyBody,
  type ListCustomerPaymentsQuery,
  type ListCustomersQuery,
  type MerchantModeParams,
  type PaymentListResponse,
  type UpdateCustomerBody,
} from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { CustomersService } from "./service.js";

export function createCustomersHandlers(service: CustomersService) {
  async function create(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Body: CreateCustomerBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<CustomerResponse> {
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
      Querystring: ListCustomersQuery;
    }>,
  ): Promise<CustomerListResponse> {
    return service.list(request.auth, request.query);
  }

  async function get(
    request: FastifyRequest<{
      Params: CustomerParams;
    }>,
  ): Promise<CustomerDetailsResponse> {
    return service.get(request.auth, request.params.customerId);
  }

  async function update(
    request: FastifyRequest<{
      Params: CustomerParams;
      Body: UpdateCustomerBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<CustomerResponse> {
    return service.update(
      request.auth,
      request.params.customerId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function anonymize(
    request: FastifyRequest<{
      Params: CustomerParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<CustomerResponse> {
    return service.anonymize(
      request.auth,
      request.params.customerId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function payments(
    request: FastifyRequest<{
      Params: CustomerParams;
      Querystring: ListCustomerPaymentsQuery;
    }>,
  ): Promise<PaymentListResponse> {
    return service.payments(
      request.auth,
      request.params.customerId,
      request.query,
    );
  }

  return { create, list, get, update, anonymize, payments };
}

export type CustomersHandlers = ReturnType<typeof createCustomersHandlers>;