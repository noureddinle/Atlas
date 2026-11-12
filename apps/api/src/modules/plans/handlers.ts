import type {
  AuthenticatedMutationHeaders,
  ChangePlanStatusBody,
  CreatePlanBody,
  ListPlansQuery,
  PlanListResponse,
  PlanParams,
  PlanResponse,
  ProductParams,
  UpdatePlanBody,
} from "@software/contract";
import { IDEMPOTENCY_KEY_HEADER } from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { PlansService } from "./service.js";

export function createPlansHandlers(service: PlansService) {
  async function create(
    request: FastifyRequest<{
      Params: ProductParams;
      Body: CreatePlanBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<PlanResponse> {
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
      Querystring: ListPlansQuery;
    }>,
  ): Promise<PlanListResponse> {
    return service.list(
      request.auth,
      request.params.productId,
      request.query,
    );
  }

  async function get(
    request: FastifyRequest<{
      Params: PlanParams;
    }>,
  ): Promise<PlanResponse> {
    return service.get(
      request.auth,
      request.params.productId,
      request.params.planId,
    );
  }

  async function update(
    request: FastifyRequest<{
      Params: PlanParams;
      Body: UpdatePlanBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<PlanResponse> {
    return service.update(
      request.auth,
      request.params.productId,
      request.params.planId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function changeStatus(
    request: FastifyRequest<{
      Params: PlanParams;
      Body: ChangePlanStatusBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<PlanResponse> {
    return service.changeStatus(
      request.auth,
      request.params.productId,
      request.params.planId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return { create, list, get, update, changeStatus };
}

export type PlansHandlers = ReturnType<typeof createPlansHandlers>;